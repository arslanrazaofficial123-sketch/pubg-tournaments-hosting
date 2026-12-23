import crypto from "crypto";
import type { Request, Response } from "express";
import archiver from "archiver";
import { env } from "../config/env.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { ProductionTeamModel } from "../models/ProductionTeam.js";
import { ProductionTournamentModel } from "../models/ProductionTournament.js";
import { RegistrationModel } from "../models/Registration.js";
import { TournamentModel } from "../models/Tournament.js";
import { deleteImageByUrl, uploadImageWithMeta } from "../services/storageService.js";
import { signToken } from "../utils/jwt.js";
import { fetchImageBuffer, sanitizePathSegment } from "../utils/imageFetch.js";

const MAX_PLAYERS = 16;
// A base64 data URL of ~8M chars is ~6MB of image data.
const MAX_DATA_URL_CHARS = 8 * 1024 * 1024;

type TeamSource = "organizer" | "link";

/** Maps a team can mark its drop spot on (names match the NodeCG minimap). */
const DROP_MAPS = ["Erangel", "Miramar", "Rondo"] as const;
type DropPoint = { x: number; y: number };
type DropMap = Record<string, DropPoint>;

/** Keeps only known maps with a valid 0..1 spot; anything else is ignored. */
export function cleanDrops(raw: unknown): DropMap {
  const out: DropMap = {};
  if (!raw || typeof raw !== "object") return out;
  for (const map of DROP_MAPS) {
    const d = (raw as Record<string, unknown>)[map] as { x?: unknown; y?: unknown } | undefined;
    const x = Number(d?.x);
    const y = Number(d?.y);
    if (d && Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1) {
      out[map] = { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
    }
  }
  return out;
}

interface PlayerDoc {
  uid: string;
  photo: string;
  bytes?: number;
}

interface TeamDoc {
  id: string;
  tournamentId: string;
  teamName: string;
  teamTag?: string;
  whatsapp?: string;
  teamLogo: string;
  logoBytes?: number;
  group?: string;
  players?: PlayerDoc[];
  drops?: DropMap;
  source?: TeamSource;
  createdAt?: Date;
  updatedAt?: Date;
}

interface TournamentDoc {
  id: string;
  name: string;
  slug?: string | null;
  acceptingUploads?: boolean;
  deadline?: Date | null;
  groupCount?: number;
  createdAt?: Date;
}

// ───────────────────────── helpers ─────────────────────────

function newSlug(): string {
  return crypto.randomBytes(8).toString("base64url").slice(0, 11);
}

function newEditToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDataImage(v: unknown): v is string {
  return typeof v === "string" && v.startsWith("data:image/") && v.length <= MAX_DATA_URL_CHARS;
}

function isOpen(t: TournamentDoc): boolean {
  if (t.acceptingUploads === false) return false;
  if (t.deadline && new Date(t.deadline).getTime() <= Date.now()) return false;
  return true;
}

async function ensureSlug<T extends TournamentDoc>(t: T): Promise<T> {
  if (t.slug) return t;
  for (let i = 0; i < 5; i++) {
    const slug = newSlug();
    try {
      await ProductionTournamentModel.updateOne(
        { id: t.id, $or: [{ slug: { $exists: false } }, { slug: null }] },
        { $set: { slug } },
      );
      const fresh = await ProductionTournamentModel.findOne({ id: t.id }).lean();
      return { ...t, slug: fresh?.slug ?? slug };
    } catch {
      // duplicate slug — retry
    }
  }
  return t;
}

function teamBytes(team: TeamDoc): number {
  return (team.logoBytes || 0) + (team.players || []).reduce((s, p) => s + (p.bytes || 0), 0);
}

const GROUP_LETTERS = "ABCDEFGH";
function groupList(t: { groupCount?: number }): string[] {
  const n = Math.max(1, Math.min(8, Math.floor(Number(t.groupCount) || 1)));
  return n > 1 ? GROUP_LETTERS.slice(0, n).split("") : [];
}
/** "" when the tournament has no groups; otherwise the chosen group letter or an error. */
function resolveGroup(t: { groupCount?: number }, raw: unknown): { group: string } | { error: string } {
  const groups = groupList(t);
  if (!groups.length) return { group: "" };
  const g = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!groups.includes(g)) return { error: `Choose a group (${groups.join(", ")})` };
  return { group: g };
}

function serializeTeam(team: TeamDoc) {
  return {
    id: team.id,
    tournamentId: team.tournamentId,
    teamName: team.teamName,
    teamTag: team.teamTag || "",
    whatsapp: team.whatsapp || "",
    teamLogo: team.teamLogo,
    group: team.group || "",
    players: (team.players || []).map((p) => ({ uid: p.uid, photo: p.photo })),
    drops: cleanDrops(team.drops),
    source: (team.source || "organizer") as TeamSource,
    bytes: teamBytes(team),
    createdAt: team.createdAt,
    updatedAt: team.updatedAt,
  };
}

function tournamentStats(teams: TeamDoc[]) {
  return {
    teamCount: teams.length,
    photoCount: teams.reduce((s, t) => s + (t.players?.length || 0), 0),
    bytes: teams.reduce((s, t) => s + teamBytes(t), 0),
  };
}

function serializeTournament(t: TournamentDoc, teams: TeamDoc[]) {
  return {
    id: t.id,
    name: t.name,
    slug: t.slug || null,
    acceptingUploads: t.acceptingUploads !== false,
    deadline: t.deadline ? new Date(t.deadline).toISOString() : null,
    groupCount: Math.max(1, t.groupCount || 1),
    groups: groupList(t),
    isOpen: isOpen(t),
    createdAt: t.createdAt,
    ...tournamentStats(teams),
    groupCounts: countTeamsPerGroup(t, teams),
  };
}

/** Teams per group letter, in the tournament's own group order (empty when it has no groups). */
function countTeamsPerGroup(t: TournamentDoc, teams: TeamDoc[]): Record<string, number> {
  const groups = groupList(t);
  const counts: Record<string, number> = {};
  for (const g of groups) counts[g] = 0;
  if (!groups.length) return counts;
  for (const team of teams) {
    const g = team.group || groups[0];
    counts[g] = (counts[g] || 0) + 1;
  }
  return counts;
}

type ParsedPlayer = { uid: string; photo: string };

/**
 * Validates team input. `existing` lets an edit keep previously-uploaded images
 * (by sending back their URL) instead of re-uploading.
 */
function validateTeamInput(
  body: Record<string, unknown>,
  existing?: TeamDoc,
): { error: string } | { teamName: string; teamTag: string; whatsapp: string; teamLogo: string; players: ParsedPlayer[]; drops?: DropMap } {
  const { teamName, teamLogo, players } = body;
  /* clan tag: kept as typed (case and symbols matter, e.g. "DKx E"), spaces at the ends trimmed */
  const teamTag = typeof body.teamTag === "string" ? body.teamTag.replace(/\s+/g, " ").trim() : "";
  if (teamTag.length > 12) {
    return { error: "Team tag is too long (max 12 characters)" };
  }

  /* WhatsApp number: required; spaces/dashes/brackets are ignored, 10-15 digits, optional leading + */
  const waRaw = typeof body.whatsapp === "string" ? body.whatsapp.replace(/[\s\-()]/g, "") : "";
  if (!/^\+?\d{10,15}$/.test(waRaw)) {
    return { error: "A valid WhatsApp number is required (10-15 digits, e.g. 03001234567)" };
  }
  const whatsapp = waRaw;

  if (!teamName || typeof teamName !== "string" || !teamName.trim()) {
    return { error: "Team name is required" };
  }
  if (teamName.trim().length > 60) {
    return { error: "Team name is too long (max 60 characters)" };
  }
  const keepLogo = existing && teamLogo === existing.teamLogo;
  if (!keepLogo && !isDataImage(teamLogo)) {
    return { error: "Team logo is required (image up to 6 MB)" };
  }
  if (players != null && !Array.isArray(players)) {
    return { error: "Players must be a list" };
  }
  const list: Array<{ uid?: unknown; photo?: unknown }> = Array.isArray(players) ? players : [];
  if (list.length > MAX_PLAYERS) {
    return { error: `Maximum ${MAX_PLAYERS} players allowed` };
  }
  const existingPhotos = new Set((existing?.players || []).map((p) => p.photo));
  const seen = new Set<string>();
  const parsed: ParsedPlayer[] = [];
  for (const p of list) {
    const uid = typeof p?.uid === "string" ? p.uid.trim() : "";
    if (!/^\d{1,32}$/.test(uid)) {
      return { error: "Each player needs a numeric UID (up to 32 digits)" };
    }
    if (seen.has(uid)) {
      return { error: `UID ${uid} is listed twice` };
    }
    seen.add(uid);
    const photo = p?.photo;
    const keep = typeof photo === "string" && existingPhotos.has(photo);
    if (!keep && !isDataImage(photo)) {
      return { error: `Player ${uid} needs a photo (image up to 6 MB)` };
    }
    parsed.push({ uid, photo: photo as string });
  }
  /* drop spots: only when the request carries them (an edit without them keeps the saved ones) */
  const drops = body.drops === undefined ? undefined : cleanDrops(body.drops);
  return { teamName: teamName.trim(), teamTag, whatsapp, teamLogo: teamLogo as string, players: parsed, ...(drops ? { drops } : {}) };
}

async function findDuplicateName(tournamentId: string, teamName: string, exceptId?: string) {
  return ProductionTeamModel.findOne({
    tournamentId,
    teamName: { $regex: `^${escapeRegex(teamName)}$`, $options: "i" },
    ...(exceptId ? { id: { $ne: exceptId } } : {}),
  }).lean();
}

/** Uploads any new data-URL images; keeps already-stored images as-is. */
async function storeTeamMedia(
  input: { teamName: string; teamTag?: string; teamLogo: string; players: ParsedPlayer[] },
  existing?: TeamDoc,
) {
  const suffix = () => crypto.randomBytes(3).toString("hex");
  const oldPlayers = new Map((existing?.players || []).map((p) => [p.photo, p]));

  const logoTask = existing && input.teamLogo === existing.teamLogo
    ? Promise.resolve({ url: existing.teamLogo, bytes: existing.logoBytes || 0 })
    : uploadImageWithMeta({
        kind: "production-logo",
        teamName: `${input.teamName}-${suffix()}`,
        dataUrl: input.teamLogo,
      });

  const playerTasks = input.players.map(async (p) => {
    const kept = oldPlayers.get(p.photo);
    if (kept) return { uid: p.uid, photo: kept.photo, bytes: kept.bytes || 0 };
    const up = await uploadImageWithMeta({
      kind: "production-photo",
      uid: `${p.uid}-${suffix()}`,
      dataUrl: p.photo,
    });
    return { uid: p.uid, photo: up.url, bytes: up.bytes };
  });

  const [logo, players] = await Promise.all([logoTask, Promise.all(playerTasks)]);
  return { teamLogo: logo.url, logoBytes: logo.bytes, players };
}

/** Deletes images that the old version of a team had but the new one no longer uses (never an image another team still uses). */
async function cleanupReplacedMedia(oldTeam: TeamDoc, newTeam: { teamLogo: string; players: PlayerDoc[] }) {
  const still = new Set([newTeam.teamLogo, ...newTeam.players.map((p) => p.photo)]);
  const gone = [oldTeam.teamLogo, ...(oldTeam.players || []).map((p) => p.photo)].filter(
    (u) => u && !still.has(u),
  );
  await Promise.all(
    gone.map(async (u) => {
      const shared = await ProductionTeamModel.exists({
        id: { $ne: oldTeam.id },
        $or: [{ teamLogo: u }, { "players.photo": u }],
      });
      if (!shared) await deleteImageByUrl(u);
    }),
  );
}

function csvField(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

/** Streams a roster ZIP matching the reference layout (roster.csv, Teams Logos/, Player Pics/). */
async function streamRosterZip(res: Response, teams: TeamDoc[], filename: string) {
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

  const archive = archiver("zip", { zlib: { level: 6 } });
  archive.on("error", (err) => {
    if (!res.headersSent) {
      res.status(500).json({ message: err.message });
    } else {
      res.destroy(err);
    }
  });
  archive.pipe(res);

  const csvLines: string[] = ["Team,UID,Photo,Logo"];
  const usedLogoNames = new Set<string>();
  const fetchedPlayerExts = new Map<string, string>();

  for (const team of teams) {
    const logoBase = sanitizePathSegment(team.teamName || "team");
    let logoName = logoBase;
    let n = 2;
    while (usedLogoNames.has(logoName)) {
      logoName = `${logoBase}-${n++}`;
    }
    usedLogoNames.add(logoName);

    let logoExt = ".png";
    if (team.teamLogo) {
      const img = await fetchImageBuffer(team.teamLogo);
      if (img) {
        logoExt = img.ext;
        archive.append(img.buffer, { name: `Teams Logos/${logoName}${img.ext}` });
      }
    }
    const logoPath = `Teams Logos/${logoName}${logoExt}`;
    const players = team.players || [];

    if (players.length === 0) {
      csvLines.push([csvField(team.teamName || ""), "", csvField("Logo only"), csvField(logoPath)].join(","));
      continue;
    }

    for (const player of players) {
      const uid = player.uid || "";
      let playerExt = fetchedPlayerExts.get(uid);
      if (playerExt === undefined) {
        playerExt = ".jpg";
        if (player.photo) {
          const img = await fetchImageBuffer(player.photo);
          if (img) {
            playerExt = img.ext;
            archive.append(img.buffer, { name: `Player Pics/${uid}${img.ext}` });
          }
        }
        fetchedPlayerExts.set(uid, playerExt);
      }
      const playerPath = `Player Pics/${uid}${playerExt}`;
      csvLines.push(
        [csvField(team.teamName || ""), uid, csvField(playerPath), csvField(logoPath)].join(","),
      );
    }
  }

  archive.append(csvLines.join("\n") + "\n", { name: "roster.csv" });
  await archive.finalize();
}

async function loadTournament(id: string): Promise<TournamentDoc | null> {
  const t = (await ProductionTournamentModel.findOne({ id }).lean()) as TournamentDoc | null;
  return t ? ensureSlug(t) : null;
}

// ───────────────────────── organizer (auth) ─────────────────────────

export const productionLogin = asyncHandler(async (req: Request, res: Response) => {
  const { username, password } = req.body;
  if (!username || !password) {
    res.status(400).json({ success: false, message: "Username and password are required" });
    return;
  }
  if (username !== env.productionUsername || password !== env.productionPassword) {
    res.status(401).json({ success: false, message: "Invalid username or password" });
    return;
  }
  const token = signToken({ uid: "production", role: "production" });
  res.json({ success: true, token });
});

export const createProductionTeam = asyncHandler(async (req: Request, res: Response) => {
  const { tournamentId } = req.body;
  if (!tournamentId || typeof tournamentId !== "string") {
    res.status(400).json({ message: "Tournament is required" });
    return;
  }
  // reuse the pictures of an earlier team picked from the library
  let libTeam: TeamDoc | undefined;
  if (typeof req.body.libraryId === "string" && /^pt-[a-f0-9]{12}$/.test(req.body.libraryId)) {
    libTeam = ((await ProductionTeamModel.findOne({ id: req.body.libraryId }).lean()) as TeamDoc | null) || undefined;
  }
  const input = validateTeamInput(req.body, libTeam);
  if ("error" in input) {
    res.status(400).json({ message: input.error });
    return;
  }
  const tournament = await ProductionTournamentModel.findOne({ id: tournamentId }).lean();
  if (!tournament) {
    res.status(404).json({ message: "Tournament not found" });
    return;
  }
  const grp = resolveGroup(tournament as TournamentDoc, req.body.group);
  if ("error" in grp) {
    res.status(400).json({ message: grp.error });
    return;
  }
  if (await findDuplicateName(tournamentId, input.teamName)) {
    res.status(409).json({ message: `A team named "${input.teamName}" already exists in this tournament` });
    return;
  }

  const media = await storeTeamMedia(input, libTeam);
  const team = await ProductionTeamModel.create({
    id: `pt-${crypto.randomBytes(6).toString("hex")}`,
    tournamentId,
    teamName: input.teamName,
    teamTag: input.teamTag,
    whatsapp: input.whatsapp,
    group: grp.group,
    drops: input.drops || {},
    source: "organizer",
    ...media,
  });

  res.status(201).json(serializeTeam(team.toObject() as TeamDoc));
});

export const listProductionTeams = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = req.query.id ? String(req.query.id) : "";
  if (!tournamentId) {
    res.status(400).json({ message: "Tournament id is required" });
    return;
  }
  const teams = (await ProductionTeamModel.find({ tournamentId })
    .sort({ createdAt: -1 })
    .lean()) as TeamDoc[];
  // teams uploaded before the tournament had groups count as Group A
  const t = (await ProductionTournamentModel.findOne({ id: tournamentId }).lean()) as TournamentDoc | null;
  const grouped = !!t && groupList(t).length > 0;
  res.json(teams.map((team) => ({ ...serializeTeam(team), group: team.group || (grouped ? "A" : "") })));
});

export const deleteProductionTeam = asyncHandler(async (req: Request, res: Response) => {
  const team = (await ProductionTeamModel.findOne({ id: req.params.teamId }).lean()) as TeamDoc | null;
  if (!team) {
    res.status(404).json({ message: "Team not found" });
    return;
  }
  await ProductionTeamModel.deleteOne({ id: team.id });
  await cleanupReplacedMedia(team, { teamLogo: "", players: [] });
  res.json({ success: true });
});

/** Moves a team to another group of its tournament (organizer only). */
export const updateProductionTeam = asyncHandler(async (req: Request, res: Response) => {
  const team = (await ProductionTeamModel.findOne({ id: req.params.teamId }).lean()) as TeamDoc | null;
  if (!team) {
    res.status(404).json({ message: "Team not found" });
    return;
  }
  const tournament = (await ProductionTournamentModel.findOne({ id: team.tournamentId }).lean()) as TournamentDoc | null;
  if (!tournament) {
    res.status(404).json({ message: "Tournament not found" });
    return;
  }
  const grp: { group: string } | { error: string } = req.body.group === undefined ? { group: team.group || "" } : resolveGroup(tournament, req.body.group);
  if ("error" in grp) {
    res.status(400).json({ message: grp.error });
    return;
  }
  /* the organizer can fix a team's clan tag from the desk */
  const tagIn = typeof req.body.teamTag === "string" ? req.body.teamTag.replace(/\s+/g, " ").trim() : null;
  if (tagIn != null && tagIn.length > 12) {
    res.status(400).json({ message: "Team tag is too long (max 12 characters)" });
    return;
  }
  /* full edit from the organizer: name, tag, logo, players, drop spots */
  if (typeof req.body.teamName === "string") {
    const input = validateTeamInput(req.body, team);
    if ("error" in input) {
      res.status(400).json({ message: input.error });
      return;
    }
    if (await findDuplicateName(team.tournamentId, input.teamName, team.id)) {
      res.status(409).json({ message: `Another team is already called "${input.teamName}"` });
      return;
    }
    const media = await storeTeamMedia(input, team);
    const updated = (await ProductionTeamModel.findOneAndUpdate(
      { id: team.id },
      { $set: { teamName: input.teamName, teamTag: input.teamTag, whatsapp: input.whatsapp, group: grp.group, ...(input.drops ? { drops: input.drops } : {}), ...media } },
      { new: true },
    ).lean()) as TeamDoc | null;
    await cleanupReplacedMedia(team, media);
    res.json(serializeTeam((updated || team) as TeamDoc));
    return;
  }
  const set: Record<string, string> = {};
  if (req.body.group !== undefined && grp.group !== (team.group || "")) set.group = grp.group;
  if (tagIn != null && tagIn !== (team.teamTag || "")) set.teamTag = tagIn;
  if (!Object.keys(set).length) {
    res.json(serializeTeam(team));
    return;
  }
  await ProductionTeamModel.updateOne({ id: team.id }, { $set: set });
  res.json({ ...serializeTeam(team), ...set });
});

export const exportProductionRoster = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = req.query.id ? String(req.query.id) : "";
  if (!tournamentId) {
    res.status(400).json({ message: "Tournament id is required" });
    return;
  }
  const teams = (await ProductionTeamModel.find({ tournamentId })
    .sort({ createdAt: 1 })
    .lean()) as TeamDoc[];
  if (teams.length === 0) {
    res.status(404).json({ message: "No teams to export" });
    return;
  }
  const t = await ProductionTournamentModel.findOne({ id: tournamentId }).lean();
  const name = sanitizePathSegment(t?.name || `production-${tournamentId}`);
  await streamRosterZip(res, teams, `${name}.zip`);
});

export const exportProductionTeam = asyncHandler(async (req: Request, res: Response) => {
  const team = (await ProductionTeamModel.findOne({ id: req.params.teamId }).lean()) as TeamDoc | null;
  if (!team) {
    res.status(404).json({ message: "Team not found" });
    return;
  }
  await streamRosterZip(res, [team], `${sanitizePathSegment(team.teamName)}.zip`);
});

export const createProductionTournament = asyncHandler(async (req: Request, res: Response) => {
  const { name, groupCount } = req.body as { name?: unknown; groupCount?: unknown };
  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ message: "Tournament name is required" });
    return;
  }
  const groups = groupCount === undefined ? 1 : Number(groupCount);
  if (!Number.isInteger(groups) || groups < 1 || groups > 8) {
    res.status(400).json({ message: "Groups must be a number from 1 to 8" });
    return;
  }
  const tournament = await ProductionTournamentModel.create({
    id: `ptn-${crypto.randomBytes(6).toString("hex")}`,
    name: name.trim().slice(0, 80),
    slug: newSlug(),
    groupCount: groups,
  });
  res.status(201).json(serializeTournament(tournament.toObject() as TournamentDoc, []));
});

export const listProductionTournaments = asyncHandler(async (_req: Request, res: Response) => {
  const tournaments = (await ProductionTournamentModel.find()
    .sort({ createdAt: -1 })
    .lean()) as TournamentDoc[];
  const teams = (await ProductionTeamModel.find(
    {},
    { tournamentId: 1, group: 1, players: 1, logoBytes: 1 },
  ).lean()) as TeamDoc[];
  const byTournament = new Map<string, TeamDoc[]>();
  for (const team of teams) {
    const list = byTournament.get(team.tournamentId) || [];
    list.push(team);
    byTournament.set(team.tournamentId, list);
  }
  const withSlugs = await Promise.all(tournaments.map((t) => ensureSlug(t)));
  res.json(withSlugs.map((t) => serializeTournament(t, byTournament.get(t.id) || [])));
});

export const getProductionTournament = asyncHandler(async (req: Request, res: Response) => {
  const t = await loadTournament(String(req.params.id));
  if (!t) {
    res.status(404).json({ message: "Tournament not found" });
    return;
  }
  const teams = (await ProductionTeamModel.find({ tournamentId: t.id }).lean()) as TeamDoc[];
  res.json(serializeTournament(t, teams));
});

export const updateProductionTournament = asyncHandler(async (req: Request, res: Response) => {
  const { name, acceptingUploads, deadline, groupCount } = req.body as {
    groupCount?: unknown;
    name?: unknown;
    acceptingUploads?: unknown;
    deadline?: unknown;
  };
  const update: Record<string, unknown> = {};

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({ message: "Tournament name cannot be empty" });
      return;
    }
    update.name = name.trim().slice(0, 80);
  }
  if (acceptingUploads !== undefined) {
    if (typeof acceptingUploads !== "boolean") {
      res.status(400).json({ message: "acceptingUploads must be true or false" });
      return;
    }
    update.acceptingUploads = acceptingUploads;
  }
  if (groupCount !== undefined) {
    const n = Number(groupCount);
    if (!Number.isInteger(n) || n < 1 || n > 8) {
      res.status(400).json({ message: "Groups must be a number from 1 to 8" });
      return;
    }
    update.groupCount = n;
  }
  if (deadline !== undefined) {
    if (deadline === null || deadline === "") {
      update.deadline = null;
    } else {
      const d = new Date(String(deadline));
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ message: "Invalid deadline" });
        return;
      }
      update.deadline = d;
    }
  }

  const t = await ProductionTournamentModel.findOneAndUpdate(
    { id: req.params.id },
    { $set: update },
    { new: true },
  ).lean();
  if (!t) {
    res.status(404).json({ message: "Tournament not found" });
    return;
  }
  const teams = (await ProductionTeamModel.find({ tournamentId: t.id }).lean()) as TeamDoc[];
  res.json(serializeTournament(await ensureSlug(t as TournamentDoc), teams));
});

export const deleteProductionTournament = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id;
  const tournament = await ProductionTournamentModel.findOne({ id }).lean();
  if (!tournament) {
    res.status(404).json({ message: "Tournament not found" });
    return;
  }
  // Teams (and their pictures) are kept in the database on purpose: they stay searchable
  // from future upload links so a returning team can pick itself instead of re-uploading.
  const keptTeams = await ProductionTeamModel.countDocuments({ tournamentId: id });
  await ProductionTournamentModel.deleteOne({ id });
  res.json({ success: true, deletedTeams: 0, keptTeams });
});

// ───────────────────────── public (share link, no account) ─────────────────────────

async function findBySlug(slug: string): Promise<TournamentDoc | null> {
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(slug)) return null;
  return (await ProductionTournamentModel.findOne({ slug }).lean()) as TournamentDoc | null;
}

function publicTournament(t: TournamentDoc) {
  return {
    name: t.name,
    isOpen: isOpen(t),
    acceptingUploads: t.acceptingUploads !== false,
    deadline: t.deadline ? new Date(t.deadline).toISOString() : null,
    maxPlayers: MAX_PLAYERS,
    groups: groupList(t),
  };
}

function publicTeam(team: TeamDoc) {
  return {
    teamName: team.teamName,
    teamTag: team.teamTag || "",
    whatsapp: team.whatsapp || "",
    teamLogo: team.teamLogo,
    group: team.group || "",
    players: (team.players || []).map((p) => ({ uid: p.uid, photo: p.photo })),
    drops: cleanDrops(team.drops),
    updatedAt: team.updatedAt,
  };
}

export const getPublicTournament = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  if (!t) {
    res.status(404).json({ message: "This upload link is not valid" });
    return;
  }
  res.json(publicTournament(t));
});

export const submitPublicTeam = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  if (!t) {
    res.status(404).json({ message: "This upload link is not valid" });
    return;
  }
  if (!isOpen(t)) {
    res.status(403).json({ message: "Uploads are closed for this tournament" });
    return;
  }
  // a returning team may reuse the pictures it uploaded for an earlier tournament
  let libTeam: TeamDoc | undefined;
  if (typeof req.body.libraryId === "string" && /^pt-[a-f0-9]{12}$/.test(req.body.libraryId)) {
    libTeam = ((await ProductionTeamModel.findOne({ id: req.body.libraryId }).lean()) as TeamDoc | null) || undefined;
  }
  const input = validateTeamInput(req.body, libTeam);
  if ("error" in input) {
    res.status(400).json({ message: input.error });
    return;
  }
  const grp = resolveGroup(t, req.body.group);
  if ("error" in grp) {
    res.status(400).json({ message: grp.error });
    return;
  }
  if (await findDuplicateName(t.id, input.teamName)) {
    res.status(409).json({
      message: `"${input.teamName}" has already been submitted. Use your edit link to change it, or contact the organizer.`,
    });
    return;
  }

  const media = await storeTeamMedia(input, libTeam);
  const editToken = newEditToken();
  await ProductionTeamModel.create({
    id: `pt-${crypto.randomBytes(6).toString("hex")}`,
    tournamentId: t.id,
    teamName: input.teamName,
    teamTag: input.teamTag,
    whatsapp: input.whatsapp,
    group: grp.group,
    drops: input.drops || {},
    source: "link",
    editTokenHash: hashToken(editToken),
    ...media,
  });

  res.status(201).json({ success: true, editToken, teamName: input.teamName });
});

/** Every team of the tournament that has marked a drop spot (shown to teams while they mark theirs). */
export const getPublicDrops = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  if (!t) {
    res.status(404).json({ message: "This upload link is not valid" });
    return;
  }
  const teams = (await ProductionTeamModel.find(
    { tournamentId: t.id },
    { teamName: 1, teamTag: 1, teamLogo: 1, group: 1, drops: 1 },
  ).lean()) as TeamDoc[];
  res.json(
    teams
      .map((team) => ({
        teamName: team.teamName,
        teamTag: team.teamTag || "",
        teamLogo: team.teamLogo,
        group: team.group || "",
        drops: cleanDrops(team.drops),
      }))
      .filter((team) => Object.keys(team.drops).length > 0),
  );
});

/** Teams from earlier tournaments (any, including deleted ones) that match a name or tag. */
export const searchPublicLibrary = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  if (!t) {
    res.status(404).json({ message: "This upload link is not valid" });
    return;
  }
  const q = String(req.query.q || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (q.length < 2) {
    res.json([]);
    return;
  }
  const rx = { $regex: escapeRegex(q), $options: "i" };
  const found = (await ProductionTeamModel.find(
    { tournamentId: { $ne: t.id }, $or: [{ teamName: rx }, { teamTag: rx }] },
    { id: 1, teamName: 1, teamTag: 1, teamLogo: 1, players: 1, updatedAt: 1 },
  )
    .sort({ updatedAt: -1 })
    .limit(60)
    .lean()) as TeamDoc[];
  const seen = new Set<string>();
  const out: Array<{ id: string; teamName: string; teamTag: string; teamLogo: string; playerCount: number }> = [];
  for (const team of found) {
    const key = `${team.teamName.trim().toLowerCase()}|${(team.teamTag || "").trim().toLowerCase()}`;
    if (seen.has(key)) continue; // newest version of each team only
    seen.add(key);
    out.push({
      id: team.id,
      teamName: team.teamName,
      teamTag: team.teamTag || "",
      teamLogo: team.teamLogo,
      playerCount: (team.players || []).length,
    });
    if (out.length >= 8) break;
  }
  res.json(out);
});

export const getPublicLibraryTeam = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  const id = String(req.params.teamId);
  const team = t && /^pt-[a-f0-9]{12}$/.test(id) ? ((await ProductionTeamModel.findOne({ id }).lean()) as TeamDoc | null) : null;
  if (!t || !team) {
    res.status(404).json({ message: "Team not found" });
    return;
  }
  res.json({ id: team.id, ...publicTeam(team), whatsapp: "", group: "" });
});

async function findTeamByToken(t: TournamentDoc, token: string): Promise<TeamDoc | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  return (await ProductionTeamModel.findOne({
    tournamentId: t.id,
    editTokenHash: hashToken(token),
  }).lean()) as TeamDoc | null;
}

export const getPublicTeam = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  const team = t ? await findTeamByToken(t, String(req.params.token)) : null;
  if (!t || !team) {
    res.status(404).json({ message: "Submission not found" });
    return;
  }
  res.json({ tournament: publicTournament(t), team: publicTeam(team) });
});

export const updatePublicTeam = asyncHandler(async (req: Request, res: Response) => {
  const t = await findBySlug(String(req.params.slug));
  const team = t ? await findTeamByToken(t, String(req.params.token)) : null;
  if (!t || !team) {
    res.status(404).json({ message: "Submission not found" });
    return;
  }
  if (!isOpen(t)) {
    res.status(403).json({ message: "Editing is closed for this tournament" });
    return;
  }
  const input = validateTeamInput(req.body, team);
  if ("error" in input) {
    res.status(400).json({ message: input.error });
    return;
  }
  const grp = resolveGroup(t, req.body.group);
  if ("error" in grp) {
    res.status(400).json({ message: grp.error });
    return;
  }
  if (await findDuplicateName(t.id, input.teamName, team.id)) {
    res.status(409).json({ message: `Another team is already called "${input.teamName}"` });
    return;
  }

  const media = await storeTeamMedia(input, team);
  const updated = (await ProductionTeamModel.findOneAndUpdate(
    { id: team.id },
    { $set: { teamName: input.teamName, teamTag: input.teamTag, whatsapp: input.whatsapp, group: grp.group, ...(input.drops ? { drops: input.drops } : {}), ...media } },
    { new: true },
  ).lean()) as TeamDoc | null;
  await cleanupReplacedMedia(team, media);

  res.json({ success: true, team: updated ? publicTeam(updated) : null });
});


// ───────── registered teams of the normal tournaments, in the same shape as the production desk ─────────
// The NodeCG dashboard ("Download & send") reads these exactly like desk tournaments/teams.

export const listRegistrationTournaments = asyncHandler(async (_req: Request, res: Response) => {
  const tournaments = (await TournamentModel.find({}, { id: 1, title: 1, status: 1, numGroups: 1 }).sort({ createdAt: -1 }).lean()) as Array<{
    id: string;
    title: string;
    status: string;
    numGroups?: number;
  }>;
  const counts = await RegistrationModel.aggregate([
    { $match: { status: { $ne: "rejected" } } },
    { $group: { _id: "$tournamentId", n: { $sum: 1 } } },
  ]);
  const byId = new Map<string, number>(counts.map((c: { _id: string; n: number }) => [c._id, c.n]));
  res.json(
    tournaments.map((t) => ({
      id: t.id,
      name: t.title,
      teamCount: byId.get(t.id) || 0,
      isOpen: t.status === "registration_open",
      groups: groupList({ groupCount: t.numGroups }),
    })),
  );
});

export const listRegisteredTeams = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = req.query.id ? String(req.query.id) : "";
  if (!tournamentId) {
    res.status(400).json({ message: "Tournament id is required" });
    return;
  }
  // approved teams by default; ?status=all also gives pending ones (rejected never)
  const statuses = req.query.status === "all" ? ["approved", "pending"] : ["approved"];
  const regs = (await RegistrationModel.find({ tournamentId, status: { $in: statuses } })
    .sort({ createdAt: 1 })
    .lean()) as Array<{
    id: string;
    tournamentId: string;
    teamName?: string;
    teamLogo?: string;
    group: string;
    slotNumber?: number | null;
    status: string;
    createdAt?: Date;
    updatedAt?: Date;
    members?: Array<{ uid: string; inGameName: string; picture?: string }>;
    drops?: unknown;
  }>;
  res.json(
    regs
      .filter((r) => r.teamName)
      .map((r) => ({
        id: r.id,
        tournamentId: r.tournamentId,
        teamName: r.teamName,
        teamLogo: r.teamLogo || "",
        group: String(r.group || "").replace(/^group\s*/i, "").trim().toUpperCase(),
        slotNumber: r.slotNumber ?? null,
        status: r.status,
        source: "registration",
        drops: cleanDrops(r.drops),
        players: (r.members || []).map((m) => ({ uid: m.uid, photo: m.picture || "", inGameName: m.inGameName })),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
  );
});
