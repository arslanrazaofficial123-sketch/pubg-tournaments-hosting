import { apiClient } from "./client";

export interface DatabaseCollectionStats {
  name: string;
  count: number;
  avgObjSize: number;
  dataSize: number;
  storageSize: number;
  indexSize: number;
  totalIndexes: number;
}

export interface DatabaseStats {
  database: string;
  dataSize: number;
  storageSize: number;
  indexSize: number;
  totalDocuments: number;
  collectionsCount: number;
  indexesCount: number;
  avgObjSize: number;
  fsUsedSize: number;
  fsTotalSize: number;
  collections: DatabaseCollectionStats[];
}

export async function fetchDatabaseStats(): Promise<DatabaseStats | null> {
  try {
    const raw = await apiClient<Partial<DatabaseStats>>("/admin/db-stats");
    /* a partial answer must never crash the admin page, so every number gets a safe default */
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return {
      database: raw.database || "MongoDB",
      dataSize: n(raw.dataSize),
      storageSize: n(raw.storageSize),
      indexSize: n(raw.indexSize),
      totalDocuments: n(raw.totalDocuments),
      collectionsCount: n(raw.collectionsCount),
      indexesCount: n(raw.indexesCount),
      avgObjSize: n(raw.avgObjSize),
      fsUsedSize: n(raw.fsUsedSize),
      fsTotalSize: n(raw.fsTotalSize),
      collections: Array.isArray(raw.collections)
        ? raw.collections.map((c) => ({
            name: String(c?.name ?? ""),
            count: n(c?.count),
            avgObjSize: n(c?.avgObjSize),
            dataSize: n(c?.dataSize),
            storageSize: n(c?.storageSize),
            indexSize: n(c?.indexSize),
            totalIndexes: n(c?.totalIndexes),
          }))
        : [],
    };
  } catch {
    return null;
  }
}
export type AlertType = "registration" | "order" | "credentials" | "contact" | "error";

export interface AlertRecipient {
  id: string;
  email: string;
  label: string;
  types: AlertType[];
  active: boolean;
}

export interface AlertRecipientsData {
  types: AlertType[];
  builtIn: string[];
  recipients: AlertRecipient[];
}

export async function fetchAlertRecipients(): Promise<AlertRecipientsData> {
  const raw = await apiClient<Partial<AlertRecipientsData>>("/admin/alert-recipients");
  return {
    types: Array.isArray(raw.types) ? raw.types : ["registration", "order", "credentials", "contact", "error"],
    builtIn: Array.isArray(raw.builtIn) ? raw.builtIn : [],
    recipients: Array.isArray(raw.recipients) ? raw.recipients : [],
  };
}

export function addAlertRecipient(input: { email: string; label?: string; types: AlertType[] }): Promise<AlertRecipient> {
  return apiClient<AlertRecipient>("/admin/alert-recipients", { method: "POST", body: JSON.stringify(input) });
}

export function updateAlertRecipient(id: string, patch: Partial<Pick<AlertRecipient, "types" | "active" | "label">>): Promise<AlertRecipient> {
  return apiClient<AlertRecipient>(`/admin/alert-recipients/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export function removeAlertRecipient(id: string): Promise<{ ok: boolean }> {
  return apiClient<{ ok: boolean }>(`/admin/alert-recipients/${id}`, { method: "DELETE" });
}

export function sendAlertTestEmail(): Promise<{ ok: boolean; to: string[] }> {
  return apiClient<{ ok: boolean; to: string[] }>("/admin/alert-recipients/test", { method: "POST", body: "{}" });
}
