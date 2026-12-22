import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "../utils/jwt.js";
import { audit } from "../services/securityService.js";

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
}

/** every change (POST/PUT/PATCH/DELETE) made by an admin or partner is written to the audit log; bodies are never stored */
export function auditStaffWrites(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") { next(); return; }
  const h = req.headers.authorization;
  const decoded = h && h.startsWith("Bearer ") ? verifyToken(h.slice(7)) : null;
  if (!decoded || (decoded.role !== "admin" && decoded.role !== "partner")) { next(); return; }
  const full = req.originalUrl.split("?")[0].replace(/^\/api/, "");
  res.on("finish", () => {
    if (full.startsWith("/auth/verify-")) return;     // logins are logged by their own handler
    const isId = (seg: string) => seg.length >= 8 && /\d/.test(seg);
    const ids = full.split("/").filter(isId);
    void audit(req, { actor: decoded.role, role: decoded.role, action: `${req.method} ${full.split("/").map((seg) => (isId(seg) ? ":id" : seg)).join("/")}`, target: ids.join("/"), status: res.statusCode });
  });
  next();
}
