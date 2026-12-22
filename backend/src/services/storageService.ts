import { v2 as cloudinary } from "cloudinary";
import { env } from "../config/env.js";

cloudinary.config({
  cloud_name: env.cloudinaryCloudName,
  api_key: env.cloudinaryApiKey,
  api_secret: env.cloudinaryApiSecret,
});

export interface UploadImageParams {
  kind: "avatar" | "team-logo" | "player-picture" | "wallet-proof" | "receipt" | "production-logo" | "production-photo" | "showcase" | "dispute" | "sponsor";
  uid?: string;
  teamName?: string;
  dataUrl: string;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
}

const FOLDER_MAP: Record<string, string> = {
  avatar: "epix/avatars",
  "team-logo": "epix/team-logos",
  "player-picture": "epix/player-pictures",
  "wallet-proof": "epix/wallet-proofs",
  receipt: "epix/receipts",
  "production-logo": "epix/production-logos",
  "production-photo": "epix/production-photos",
  showcase: "epix/showcase",
  dispute: "epix/disputes",
  sponsor: "epix/sponsors",
};

export async function uploadImageWithMeta(
  params: UploadImageParams,
): Promise<{ url: string; bytes: number }> {
  const { kind, uid, teamName, dataUrl } = params;

  const match = dataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
  if (!match) throw new Error("Invalid data URL");

  const folder = FOLDER_MAP[kind] || "epix/misc";
  const baseName = sanitizeFilename(
    kind === "team-logo" || kind === "production-logo"
      ? teamName || uid || "logo"
      : kind === "wallet-proof"
        ? `${uid || "proof"}-${Date.now()}`
        : uid || kind
  );

  const result = await cloudinary.uploader.upload(dataUrl, {
    folder,
    public_id: baseName,
    overwrite: true,
    resource_type: "image",
  });

  return { url: result.secure_url, bytes: Number(result.bytes) || 0 };
}

export async function uploadImage(params: UploadImageParams): Promise<string> {
  const { url } = await uploadImageWithMeta(params);
  return url;
}

/** Best-effort removal of a Cloudinary image by its delivery URL. Never throws. */
export async function deleteImageByUrl(url: string): Promise<void> {
  try {
    if (!url || !url.includes("res.cloudinary.com")) return;
    const m = new URL(url).pathname.match(/\/image\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(epix\/.+)\.[a-z0-9]+$/i);
    if (!m) return;
    await cloudinary.uploader.destroy(decodeURIComponent(m[1]), { resource_type: "image" });
  } catch {
    /* ignore — storage cleanup is best-effort */
  }
}
