import { apiClient } from "./client";

export interface MyExtras {
  streamUrl: string; replays: { title: string; url: string }[]; groupLink: string;
  registrationId: string; status: string; captain: boolean;
  payouts: { place: string; amount: number; paid: boolean; paidAt: string | null; method: string }[];
}
export interface MyReferral { code: string | null; bonus: number; referred: { teamName: string; status: string; rewarded: boolean }[]; approved: number }
export interface MyDispute { id: string; tournamentId: string; registrationId: string; matchRef: string; message: string; status: string; adminReply: string; createdAt: string }

export const fetchMyExtras = (tournamentId: string) => apiClient<MyExtras>(`/extras/${tournamentId}/mine`);
export const fetchMyReferral = () => apiClient<MyReferral>("/referrals/me");
export const fetchMyDisputes = () => apiClient<MyDispute[]>("/disputes/mine");
export const fileDispute = (p: { registrationId: string; message: string; matchRef?: string; evidence?: string }) =>
  apiClient<{ id: string }>("/disputes", { method: "POST", body: JSON.stringify(p) });

/* ---- public ---- */
export interface LiveTeam { id: string; teamName: string; teamLogo: string; group: string; stage: number; kills: number; chickenDinner: number; totalPoints: number; slotNumber: number | null; position: number }
export interface LiveData { tournament: { id: string; title: string; status: string; prizePool?: string }; hidden: boolean; streamUrl?: string; replays?: { title: string; url: string }[]; teams: LiveTeam[]; updatedAt?: string }
export const fetchLive = (id: string) => apiClient<LiveData>(`/public/live/${id}`);
export interface TeamProfile { id: string; teamName: string; teamLogo: string; members: { uid: string; inGameName: string; picture: string; captain: boolean }[]; totals: { tournaments: number; kills: number; chickenDinner: number; points: number; bestRank: number }; history: { registrationId: string; tournamentId: string; tournament: string; kills: number; chickenDinner: number; totalPoints: number; rank: number }[] }
export const fetchTeamProfile = (regId: string) => apiClient<TeamProfile>(`/public/teams/${regId}`);
export interface PlayerProfile { uid: string; inGameName: string; picture: string; note: string; totals: { tournaments: number; teamKills: number; teamWins: number; teamPoints: number }; tournaments: { registrationId: string; tournament: string; teamName: string; kills: number; chickenDinner: number; totalPoints: number; rank: number }[] }
export const fetchPlayerProfile = (uid: string) => apiClient<PlayerProfile>(`/public/players/${encodeURIComponent(uid)}`);
export interface PublicSponsor { id: string; name: string; logo: string; link: string; tier: string; note: string }
export const fetchSponsors = () => apiClient<PublicSponsor[]>("/public/sponsors");
export const sponsorClicked = (id: string) => apiClient<{ ok: boolean }>(`/public/sponsors/${id}/click`, { method: "POST", body: "{}" }).catch(() => undefined);
export interface TrackedOrder { id: string; packageLabel: string; ucAmount: number; price: number; status: string; steps: string[]; adminNote: string; createdAt: string; updatedAt: string }
export const trackOrder = (id: string, phone: string) => apiClient<TrackedOrder>(`/public/order/${encodeURIComponent(id)}?phone=${encodeURIComponent(phone)}`);

/* ---- admin ---- */
export interface Payout { id: string; place: string; registrationId: string; teamName: string; amount: number; paid: boolean; paidAt?: string | null; method: string; note: string }
export interface AdminExtras { tournamentId: string; groupLink: string; streamUrl: string; replays: { title: string; url: string }[]; payouts: Payout[]; livePublic: boolean; teams: { id: string; teamName: string; captainUid: string }[] }
export const adminGetExtras = (tid: string) => apiClient<AdminExtras>(`/admin/extras/${tid}`);
export const adminSaveExtras = (tid: string, b: Partial<Pick<AdminExtras, "groupLink" | "streamUrl" | "replays" | "livePublic">>) => apiClient<AdminExtras>(`/admin/extras/${tid}`, { method: "PUT", body: JSON.stringify(b) });
export const adminSavePayouts = (tid: string, payouts: Partial<Payout>[]) => apiClient<Payout[]>(`/admin/extras/${tid}/payouts`, { method: "PUT", body: JSON.stringify({ payouts }) });
export const adminPayToWallet = (tid: string, pid: string) => apiClient<{ success: boolean }>(`/admin/extras/${tid}/payouts/${pid}/wallet`, { method: "POST", body: "{}" });

export interface AdminSponsor extends PublicSponsor { active: boolean; clicks: number; order: number }
export const adminListSponsors = () => apiClient<AdminSponsor[]>("/admin/sponsors");
export const adminSaveSponsor = (b: Partial<AdminSponsor>) => b.id ? apiClient<AdminSponsor>(`/admin/sponsors/${b.id}`, { method: "PUT", body: JSON.stringify(b) }) : apiClient<AdminSponsor>("/admin/sponsors", { method: "POST", body: JSON.stringify(b) });
export const adminDeleteSponsor = (id: string) => apiClient<{ ok: boolean }>(`/admin/sponsors/${id}`, { method: "DELETE" });

export interface AdminDispute { id: string; tournamentId: string; registrationId: string; teamName: string; uid: string; matchRef: string; message: string; evidence: string; status: string; adminReply: string; createdAt: string }
export const adminListDisputes = (status = "") => apiClient<AdminDispute[]>(`/admin/disputes${status ? `?status=${status}` : ""}`);
export const adminUpdateDispute = (id: string, b: { status?: string; adminReply?: string }) => apiClient<AdminDispute>(`/admin/disputes/${id}`, { method: "PATCH", body: JSON.stringify(b) });

export interface ReferralAdmin { bonus: number; referrers: { uid: string; name: string; total: number; approved: number; rewarded: number }[] }
export const adminGetReferrals = () => apiClient<ReferralAdmin>("/admin/referral-settings");
export const adminSetReferralBonus = (bonus: number) => apiClient<ReferralAdmin>("/admin/referral-settings", { method: "PUT", body: JSON.stringify({ bonus }) });

export interface WaStatus { configured: boolean; gatewayOnline: boolean; gatewayConnected: boolean; number: string; lastSeenSecondsAgo: number | null; pending: number; sent: number; failed: number }
export const adminWaStatus = () => apiClient<WaStatus>("/admin/whatsapp/status");
export const adminWaTest = (to: string, text?: string) => apiClient<{ how: string; messageId: string }>("/admin/whatsapp/test", { method: "POST", body: JSON.stringify({ to, text }) });
export const adminWaMessage = (id: string) => apiClient<{ status: string; tries: number; error: string; sentAt: string | null }>(`/admin/whatsapp/message/${id}`);

/** downloads the backup file (needs the admin token, so it cannot be a plain link) */
export async function downloadBackup(): Promise<void> {
  const { API_BASE_URL } = await import("./client");
  const res = await fetch(`${API_BASE_URL}/admin/backup`, { headers: { Authorization: `Bearer ${sessionStorage.getItem("admin_token") || ""}` } });
  if (!res.ok) throw new Error("Could not create the backup.");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `epix-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
