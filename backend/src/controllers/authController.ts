import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import {
  findUserByUid,
  isUidAvailable,
  loginUser,
  registerUser,
  registerEmailUser,
  deleteUserByUid,
  getAllUsers,
  findOrCreateUser,
  googleSignIn,
  linkUidToUser,
  updateUserProfile,
  changeUserPassword,
  setUserPassword,
} from "../services/authService.js";
import { lookupPlayerByUid } from "../services/playerLookupService.js";
import { uploadImage } from "../services/storageService.js";
import { env } from "../config/env.js";
import {
  validateRegisterPayload,
  isIntegerOnly,
} from "../utils/validation.js";
import { signToken } from "../utils/jwt.js";
import { audit, clearFails, getEpoch, getTotpSecret, lockRemainingMs, registerFail, LOCK_SECONDS } from "../services/securityService.js";
import { verifyTotp } from "../utils/totp.js";


export const register = asyncHandler(async (req: Request, res: Response) => {
  res.status(404).json({ message: "Registration is disabled. Please link your UID to sign in." });
});

export const registerEmail = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;
  const normalizedEmail = String(email ?? "").trim().toLowerCase();

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ message: "Enter a valid email address" });
    return;
  }

  if (!password || String(password).length < 6) {
    res.status(400).json({ message: "Password must be at least 6 characters" });
    return;
  }

  try {
    const user = await registerEmailUser({
      email: normalizedEmail,
      password: String(password),
    });
    const token = signToken({ uid: user.uid, role: "user" });
    res.status(201).json({ ...user, token });
  } catch (error: any) {
    if (error?.message === "EMAIL_ALREADY_EXISTS") {
      res.status(409).json({ message: "An account with this email already exists. Please log in." });
      return;
    }
    console.error("Email registration failed:", error);
    res.status(500).json({ message: "Could not create the account. Please try again." });
  }
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, uid, inGameName, password } = req.body;

  // Email + password is the primary sign-in. UID stays supported for legacy accounts.
  if (email !== undefined && String(email).trim() !== "") {
    const normalizedEmail = String(email).trim().toLowerCase();

    if (!password) {
      res.status(400).json({ message: "Password is required" });
      return;
    }

    const user = await loginUser({ email: normalizedEmail, password: String(password) });
    if (!user) {
      res.status(401).json({ message: "Invalid email or password" });
      return;
    }
    const token = signToken({ uid: user.uid, role: "user" });
    res.json({ ...user, token });
    return;
  }

  if (!uid?.trim()) {
    res.status(400).json({ message: "Email is required" });
    return;
  }

  if (!isIntegerOnly(String(uid).trim())) {
    res.status(400).json({ message: "UID must contain integers only" });
    return;
  }

  if (password) {
    const user = await loginUser({ uid: String(uid).trim(), password: String(password) });
    if (!user) {
      res.status(401).json({ message: "Invalid UID or password" });
      return;
    }
    const token = signToken({ uid: user.uid, role: "user" });
    res.json({ ...user, token });
    return;
  }

  const user = await findOrCreateUser(String(uid), inGameName ? String(inGameName) : undefined);

  const token = signToken({ uid: user.uid, role: "user" });
  res.json({ ...user, token });
});

export const googleLogin = asyncHandler(async (req: Request, res: Response) => {
  const { credential } = req.body;

  if (!credential || typeof credential !== "string") {
    res.status(400).json({ message: "Google credential is required" });
    return;
  }

  try {
    const user = await googleSignIn(credential);
    const token = signToken({ uid: user.uid, role: "user" });
    res.json({ ...user, token });
  } catch (error: any) {
    if (error?.message === "GOOGLE_NOT_CONFIGURED") {
      res.status(503).json({ message: "Google sign-in is not configured yet" });
      return;
    }
    res.status(401).json({ message: "Google sign-in failed. Please try again." });
  }
});

export const linkUid = asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const currentUid = authReq.user?.uid;
  const { uid } = req.body;

  if (!currentUid) {
    res.status(401).json({ message: "Not authenticated" });
    return;
  }

  if (!uid || !String(uid).trim()) {
    res.status(400).json({ message: "UID is required" });
    return;
  }

  if (!isIntegerOnly(String(uid).trim())) {
    res.status(400).json({ message: "UID must contain integers only" });
    return;
  }

  try {
    const user = await linkUidToUser(currentUid, String(uid).trim());
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    const token = signToken({ uid: user.uid, role: "user" });
    res.json({ ...user, token });
  } catch (error: any) {
    if (error?.message === "UID_ALREADY_LINKED") {
      res.status(409).json({ message: "This UID is already linked to another account" });
      return;
    }
    throw error;
  }
});

export const checkUid = asyncHandler(async (req: Request, res: Response) => {
  const uid = String(req.params.uid ?? "");

  if (!uid.trim()) {
    res.status(400).json({ message: "UID is required" });
    return;
  }

  if (!isIntegerOnly(uid)) {
    res.status(400).json({ message: "UID must contain integers only" });
    return;
  }

  const available = await isUidAvailable(uid);
  res.json({ available });
});

export const lookupPlayer = asyncHandler(async (req: Request, res: Response) => {
  const uid = String(req.params.uid ?? "");

  if (!uid.trim()) {
    res.status(400).json({ message: "UID is required" });
    return;
  }

  if (!isIntegerOnly(uid)) {
    res.status(400).json({ message: "UID must contain integers only" });
    return;
  }

  const result = await lookupPlayerByUid(uid);
  res.json(result);
});

export const getUser = asyncHandler(async (req: Request, res: Response) => {
  const uid = String(req.params.uid ?? "");
  const user = await findUserByUid(uid);

  if (!user) {
    res.status(404).json({ message: "User not found" });
    return;
  }

  res.json(user);
});

export const deleteUser = asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const requester = authReq.user;
  const uid = String(req.params.uid ?? "");

  // Allow admins to delete any account, or users to delete only their own
  if (requester?.role !== "admin" && requester?.uid !== uid) {
    res.status(403).json({ message: "Access denied. You can only delete your own account." });
    return;
  }

  const deleted = await deleteUserByUid(uid);

  if (!deleted) {
    res.status(404).json({ message: "User not found" });
    return;
  }

  res.json({ success: true, message: "User deleted successfully" });
});

export const getUsers = asyncHandler(async (req: Request, res: Response) => {
  const users = await getAllUsers();
  res.json(users);
});

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { AdminSettingModel } from "../models/AdminSetting.js";

/** Same text, compared in constant time. */
function sameSecret(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Checks a panel password. The password saved from the panel (hashed in the database) wins; if none was saved,
 * the ADMIN_PASSWORD / PARTNER_PASSWORD set on the server is used. There is no built-in password: with neither
 * set, nobody can log in ("unset").
 */
async function checkPanelPassword(key: "admin_password" | "partner_password", input: string, envValue: string): Promise<"ok" | "bad" | "unset"> {
  const setting = await AdminSettingModel.findOne({ key });
  if (setting) return (await bcrypt.compare(input, setting.value)) ? "ok" : "bad";
  if (!envValue) return "unset";
  return sameSecret(input, envValue) ? "ok" : "bad";
}

/** true when the text is the current admin password (used to confirm sensitive steps) */
export async function bcryptCheckAdmin(input: string): Promise<boolean> {
  if (!input) return false;
  return (await checkPanelPassword("admin_password", input, env.adminPassword)) === "ok";
}

const UNSET_MSG = "The panel password is not set on the server. Set ADMIN_PASSWORD (or PARTNER_PASSWORD) in the hosting settings.";

/** answers 429 and returns true while this address is locked out */
async function rejectIfLocked(kind: string, req: Request, res: Response): Promise<boolean> {
  const ms = await lockRemainingMs(kind, req);
  if (ms <= 0) return false;
  res.status(429).json({ success: false, message: `Too many wrong attempts in a row. Wait ${Math.ceil(ms / 1000)} seconds and try again.` });
  return true;
}

async function wrongPassword(kind: string, req: Request, res: Response) {
  const r = await registerFail(kind, req);
  await audit(req, { actor: kind, role: kind, action: "login-failed", status: 401, note: r.locked ? "address locked" : "" });
  res.status(401).json({
    success: false,
    message: r.locked ? `Too many wrong attempts. Wait ${LOCK_SECONDS} seconds and try again.` : (r.left <= 3 ? `Incorrect password. ${r.left} attempt(s) left before a short pause.` : "Incorrect password."),
  });
}

export const verifyAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { password, code } = req.body;
  if (!password || typeof password !== "string") {
    res.status(400).json({ success: false, message: "Password is required" });
    return;
  }
  if (await rejectIfLocked("admin", req, res)) return;

  const result = await checkPanelPassword("admin_password", password, env.adminPassword);
  if (result === "unset") {
    res.status(503).json({ success: false, message: UNSET_MSG });
    return;
  }
  if (result !== "ok") { await wrongPassword("admin", req, res); return; }

  const totp = await getTotpSecret();
  if (totp) {
    if (!code) {
      res.status(401).json({ success: false, needsCode: true, message: "Enter the 6-digit code from your authenticator app." });
      return;
    }
    if (!verifyTotp(totp, String(code))) {
      const r = await registerFail("admin", req);
      await audit(req, { actor: "admin", role: "admin", action: "login-2fa-failed", status: 401 });
      res.status(401).json({ success: false, needsCode: true, message: r.locked ? `Too many wrong attempts. Wait ${LOCK_SECONDS} seconds and try again.` : `Wrong code. ${r.left} attempt(s) left.` });
      return;
    }
  }

  await clearFails("admin", req);
  await audit(req, { actor: "admin", role: "admin", action: "login", status: 200, note: totp ? "with 2FA" : "no 2FA" });
  const token = signToken({ uid: "admin", role: "admin", ep: await getEpoch() }, 8);
  res.json({ success: true, token });
});

export const verifyPartner = asyncHandler(async (req: Request, res: Response) => {
  const { password } = req.body;
  if (!password || typeof password !== "string") {
    res.status(400).json({ success: false, message: "Password is required" });
    return;
  }
  if (await rejectIfLocked("partner", req, res)) return;

  const result = await checkPanelPassword("partner_password", password, env.partnerPassword);
  if (result === "ok") {
    await clearFails("partner", req);
    await audit(req, { actor: "partner", role: "partner", action: "login", status: 200 });
    const token = signToken({ uid: "partner", role: "partner", ep: await getEpoch() }, 12);
    res.json({ success: true, token });
  } else if (result === "unset") {
    res.status(503).json({ success: false, message: UNSET_MSG });
  } else {
    await wrongPassword("partner", req, res);
  }
});

export const changePartnerPassword = asyncHandler(async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    res.status(400).json({ message: "Current password and new password are required" });
    return;
  }

  if (typeof currentPassword !== "string" || typeof newPassword !== "string" || newPassword.length < 8) {
    res.status(400).json({ message: "The new password must be at least 8 characters long." });
    return;
  }

  if (await rejectIfLocked("admin", req, res)) return;
  const check = await checkPanelPassword("partner_password", currentPassword, env.partnerPassword);
  if (check !== "ok") {
    if (check === "bad") await registerFail("admin", req);
    res.status(400).json({ message: check === "unset" ? UNSET_MSG : "Incorrect current partner password" });
    return;
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  await AdminSettingModel.findOneAndUpdate(
    { key: "partner_password" },
    { value: newHash },
    { upsert: true, new: true }
  );

  await audit(req, { actor: "admin", role: "admin", action: "partner-password-changed", status: 200 });
  res.json({ success: true, message: "Partner password updated successfully" });
});

export const changeAdminPassword = asyncHandler(async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    res.status(400).json({ message: "Current password and new password are required" });
    return;
  }

  if (typeof currentPassword !== "string" || typeof newPassword !== "string" || newPassword.length < 8) {
    res.status(400).json({ message: "The new password must be at least 8 characters long." });
    return;
  }

  if (await rejectIfLocked("admin", req, res)) return;
  const check = await checkPanelPassword("admin_password", currentPassword, env.adminPassword);
  if (check !== "ok") {
    if (check === "bad") await registerFail("admin", req);
    res.status(400).json({ message: check === "unset" ? UNSET_MSG : "Incorrect current password" });
    return;
  }

  // Hash new password using bcrypt
  const newHash = await bcrypt.hash(newPassword, 10);
  await AdminSettingModel.findOneAndUpdate(
    { key: "admin_password" },
    { value: newHash },
    { upsert: true, new: true }
  );

  await audit(req, { actor: "admin", role: "admin", action: "admin-password-changed", status: 200 });
  res.json({ success: true, message: "Admin password updated successfully" });
});

export async function updateProfileHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const { inGameName, whatsapp, bio, avatar } = req.body || {};
    const updated = await updateUserProfile(req.user!.uid, { inGameName, whatsapp, bio, avatar });
    res.json(updated);
  } catch (err: any) {
    const code = err?.message || "";
    if (code === "USER_NOT_FOUND") return res.status(404).json({ message: "User not found." });
    if (code === "INGAMENAME_REQUIRED") return res.status(400).json({ message: "In-game name is required." });
    if (code === "INGAMENAME_ALREADY_EXISTS") return res.status(409).json({ message: "In-game name is already taken." });
    if (code === "WHATSAPP_ALREADY_EXISTS") return res.status(409).json({ message: "WhatsApp number is already registered." });
    res.status(500).json({ message: "Failed to update profile." });
  }
}

export async function changePasswordHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "Current and new passwords are required." });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match." });
    }
    await changeUserPassword(req.user!.uid, currentPassword, newPassword);
    res.json({ success: true, message: "Password updated successfully." });
  } catch (err: any) {
    const code = err?.message || "";
    if (code === "USER_NOT_FOUND") return res.status(404).json({ message: "User not found." });
    if (code === "PASSWORD_NOT_SET") return res.status(400).json({ message: "This account uses Google login and has no password." });
    if (code === "CURRENT_PASSWORD_WRONG") return res.status(400).json({ message: "Current password is incorrect." });
    res.status(500).json({ message: "Failed to change password." });
  }
}

export async function setPasswordHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const { newPassword, confirmPassword } = req.body || {};
    if (!newPassword) {
      return res.status(400).json({ message: "New password is required." });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match." });
    }
    await setUserPassword(req.user!.uid, newPassword);
    res.json({ success: true, message: "Password set successfully." });
  } catch (err: any) {
    const code = err?.message || "";
    if (code === "USER_NOT_FOUND") return res.status(404).json({ message: "User not found." });
    if (code === "PASSWORD_ALREADY_SET") return res.status(400).json({ message: "Password already set. Use change password instead." });
    res.status(500).json({ message: "Failed to set password." });
  }
}

export async function uploadAvatarHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const { dataUrl } = req.body || {};
    if (!dataUrl || !/^data:image\/[a-z0-9.+-]+;base64,/i.test(String(dataUrl))) {
      return res.status(400).json({ message: "Valid image data URL required." });
    }
    if (dataUrl.length > 5 * 1024 * 1024) {
      return res.status(400).json({ message: "Image too large (max 5MB)." });
    }
    const authReq = req as AuthenticatedRequest;
    const avatarUrl = await uploadImage({
      kind: "avatar",
      uid: authReq.user?.uid,
      dataUrl,
    });
    res.json({ avatarUrl });
  } catch (err: any) {
    console.error("Avatar upload failed:", err?.message, err?.http_code, JSON.stringify(err));
    res.status(502).json({ message: "Picture storage is temporarily unavailable.", detail: err?.message });
  }
}

