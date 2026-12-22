import { apiClient } from "./client";

export interface AuditEntry { at: string; actor: string; role: string; action: string; target: string; status: number; ip: string; note: string }

export const fetchSecurityStatus = () => apiClient<{ twoFactorEnabled: boolean; passwordSavedInPanel: boolean }>("/admin/security/status");
export const startTwoFactor = () => apiClient<{ secret: string; otpauth: string }>("/admin/security/2fa/setup", { method: "POST", body: "{}" });
export const enableTwoFactor = (code: string) => apiClient<{ success: boolean }>("/admin/security/2fa/enable", { method: "POST", body: JSON.stringify({ code }) });
export const disableTwoFactor = (password: string, code: string) => apiClient<{ success: boolean }>("/admin/security/2fa/disable", { method: "POST", body: JSON.stringify({ password, code }) });
export const signOutEverywhere = () => apiClient<{ success: boolean }>("/admin/security/sign-out-everywhere", { method: "POST", body: "{}" });
export async function fetchAuditLog(q = "", limit = 150): Promise<AuditEntry[]> {
  const r = await apiClient<{ entries?: AuditEntry[] }>(`/admin/audit-log?limit=${limit}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  return Array.isArray(r.entries) ? r.entries : [];
}
