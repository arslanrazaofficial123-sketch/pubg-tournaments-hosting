"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Mail, Trash2, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  addAlertRecipient, fetchAlertRecipients, removeAlertRecipient, sendAlertTestEmail, updateAlertRecipient,
  type AlertRecipient, type AlertRecipientsData, type AlertType,
} from "@/services/api/admin";

export const ALERT_LABELS: Record<AlertType, { title: string; hint: string }> = {
  registration: { title: "New registrations", hint: "A team or player registers for a tournament" },
  order: { title: "Shop orders", hint: "A new UC / shop order is placed" },
  credentials: { title: "Room ID sent", hint: "Report when a match's Room ID / Password goes out" },
  contact: { title: "Contact messages", hint: "Someone writes on the Contact page" },
  error: { title: "Website errors", hint: "A server or page error is reported" },
};

interface Props {
  notify: (message: string, type: "success" | "error" | "info" | "warning") => void;
}

export function AlertSettings({ notify }: Props) {
  const [data, setData] = useState<AlertRecipientsData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const [newTypes, setNewTypes] = useState<AlertType[]>([]);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await fetchAlertRecipients();
      setData(d);
      setNewTypes((prev) => (prev.length ? prev : d.types));
      setLoadError(false);
    } catch (err) {
      console.error("Could not load alert recipients:", err);
      setLoadError(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const toggleNew = (t: AlertType) => setNewTypes((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  const add = async () => {
    if (!email.trim()) { notify("Enter an email address.", "warning"); return; }
    if (newTypes.length === 0) { notify("Tick at least one alert type.", "warning"); return; }
    setBusy(true);
    try {
      await addAlertRecipient({ email: email.trim(), label: label.trim(), types: newTypes });
      setEmail(""); setLabel("");
      await load();
      notify("Email added. It will receive the ticked alerts from now on.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not add this email.", "error");
    } finally { setBusy(false); }
  };

  const patch = async (r: AlertRecipient, change: Partial<Pick<AlertRecipient, "types" | "active">>) => {
    try {
      await updateAlertRecipient(r.id, change);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save the change.", "error");
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const r = await sendAlertTestEmail();
      notify(`Test email sent to ${r.to.length} inbox${r.to.length === 1 ? "" : "es"}. Check them (and the spam folder).`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "The test email could not be sent.", "error");
    } finally { setTesting(false); }
  };

  const remove = async (r: AlertRecipient) => {
    try {
      await removeAlertRecipient(r.id);
      await load();
      notify(`${r.email} removed. It will not get alerts any more.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not remove it.", "error");
    }
  };

  if (loadError) return <p className="text-sm text-red-400">Could not load the alert settings. Refresh the page and try again.</p>;
  if (!data) return <p className="text-sm text-text-primary/60">Loading...</p>;

  const types = data.types;

  return (
    <div className="space-y-6">
      <div className="admin-card p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><UserPlus className="h-5 w-5 text-accent" /> Add an email for alerts</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" aria-label="Email address"
            className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name (optional), e.g. Co-admin" aria-label="Name"
            className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {types.map((t) => {
            const on = newTypes.includes(t);
            return (
              <button key={t} type="button" onClick={() => toggleNew(t)} aria-pressed={on} title={ALERT_LABELS[t]?.hint}
                className={cn("min-h-[40px] cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors", on ? "border-accent bg-accent/15 text-accent" : "border-border text-text-primary/70")}>
                {ALERT_LABELS[t]?.title ?? t}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={add} disabled={busy}
          className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-accent px-6 text-sm font-bold uppercase tracking-wider text-bg-primary disabled:opacity-50">
          <Mail className="h-4 w-4" /> {busy ? "Adding..." : "Add email"}
        </button>
      </div>

      <div className="admin-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><BellRing className="h-5 w-5 text-accent" /> Who gets which alert</h3>
          <button type="button" onClick={sendTest} disabled={testing}
            className="min-h-[40px] cursor-pointer rounded-full border border-accent px-4 text-xs font-bold uppercase tracking-wider text-accent disabled:opacity-50">
            {testing ? "Sending..." : "Send a test email to everyone"}
          </button>
        </div>
        <div className="mt-4 space-y-3">
          {data.builtIn.map((e) => (
            <div key={e} className="rounded-xl border border-border bg-white/[0.02] p-3">
              <p className="break-all text-sm font-semibold text-text-primary">{e}</p>
              <p className="mt-1 text-xs text-text-primary/50">Main admin inbox: gets every alert. It is set on the server, so it cannot be removed here.</p>
            </div>
          ))}
          {data.recipients.length === 0 && <p className="text-sm text-text-primary/50">No extra emails added yet.</p>}
          {data.recipients.map((r) => (
            <div key={r.id} className={cn("rounded-xl border border-border bg-white/[0.02] p-3", !r.active && "opacity-60")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-all text-sm font-semibold text-text-primary">{r.email}</p>
                  {r.label && <p className="text-xs text-text-primary/50">{r.label}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => patch(r, { active: !r.active })} className="min-h-[36px] cursor-pointer rounded-full border border-border px-3 text-xs font-bold uppercase tracking-wider text-text-primary/80">
                    {r.active ? "Pause" : "Resume"}
                  </button>
                  <button type="button" onClick={() => remove(r)} aria-label={`Remove ${r.email}`} className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border border-red-500/40 px-3 text-xs font-bold uppercase tracking-wider text-red-400">
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {types.map((t) => {
                  const on = r.types.includes(t);
                  return (
                    <button key={t} type="button" aria-pressed={on} title={ALERT_LABELS[t]?.hint}
                      onClick={() => patch(r, { types: on ? r.types.filter((x) => x !== t) : [...r.types, t] })}
                      className={cn("min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors", on ? "border-accent bg-accent/15 text-accent" : "border-border text-text-primary/60")}>
                      {ALERT_LABELS[t]?.title ?? t}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
