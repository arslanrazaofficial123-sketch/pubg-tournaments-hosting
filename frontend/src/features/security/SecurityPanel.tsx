"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, LogOut, ScrollText, Download } from "lucide-react";
import { downloadBackup } from "@/services/api/extras";
import {
  disableTwoFactor, enableTwoFactor, fetchAuditLog, fetchSecurityStatus, signOutEverywhere, startTwoFactor, type AuditEntry,
} from "@/services/api/security";

interface Props { notify: (message: string, type: "success" | "error" | "info" | "warning") => void; onSignedOut: () => void }

const input = "w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary";
const btn = "min-h-[44px] cursor-pointer rounded-full px-5 text-xs font-bold uppercase tracking-wider disabled:opacity-50";

export function SecurityPanel({ notify, onSignedOut }: Props) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<{ secret: string; otpauth: string } | null>(null);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<AuditEntry[]>([]);
  const [q, setQ] = useState("");

  const loadLog = useCallback(async (query = "") => {
    try { setLog(await fetchAuditLog(query)); } catch { setLog([]); }
  }, []);

  useEffect(() => {
    fetchSecurityStatus().then((s) => setEnabled(s.twoFactorEnabled)).catch(() => setEnabled(false));
    void loadLog();
  }, [loadLog]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { notify(e instanceof Error ? e.message : "Something went wrong.", "error"); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <div className="admin-card p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><ShieldCheck className="h-5 w-5 text-accent" /> Two-step login (2FA)</h3>
        <p className="mt-2 text-sm text-text-primary/60">
          With this on, the admin password alone is not enough: you also type a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy) on your phone.
        </p>

        {enabled === null && <p className="mt-3 text-sm text-text-primary/50">Loading...</p>}

        {enabled === false && !setup && (
          <button type="button" className={`${btn} mt-4 bg-accent text-bg-primary`} disabled={busy}
            onClick={() => run(async () => setSetup(await startTwoFactor()))}>Turn on 2FA</button>
        )}

        {enabled === false && setup && (
          <div className="mt-4 space-y-3 rounded-xl border border-border bg-white/[0.02] p-4">
            <p className="text-sm text-text-primary/80">1. In your authenticator app choose <b>Add account → Enter a setup key</b>, and type this key:</p>
            <p className="select-all break-all rounded-lg bg-black/30 p-3 font-mono text-sm tracking-widest text-accent" data-testid="totp-secret">{setup.secret}</p>
            <p className="text-xs text-text-primary/50">On a phone you can also tap <a className="text-accent underline" href={setup.otpauth}>this link</a> to open the app directly.</p>
            <p className="text-sm text-text-primary/80">2. Type the 6-digit code the app shows now:</p>
            <input className={input} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" aria-label="6-digit code" />
            <button type="button" className={`${btn} bg-accent text-bg-primary`} disabled={busy || code.length !== 6}
              onClick={() => run(async () => { await enableTwoFactor(code); setEnabled(true); setSetup(null); setCode(""); notify("2FA is on. From now on login asks for the code.", "success"); void loadLog(q); })}>
              Confirm and turn on
            </button>
          </div>
        )}

        {enabled === true && (
          <div className="mt-4 space-y-3 rounded-xl border border-border bg-white/[0.02] p-4">
            <p className="text-sm font-semibold text-green-400">2FA is ON.</p>
            <p className="text-xs text-text-primary/50">To turn it off, enter your admin password and a current code.</p>
            <input className={input} type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Admin password" aria-label="Admin password" autoComplete="off" />
            <input className={input} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" aria-label="6-digit code" />
            <button type="button" className={`${btn} border border-red-500/40 text-red-400`} disabled={busy || !pw || code.length !== 6}
              onClick={() => run(async () => { await disableTwoFactor(pw, code); setEnabled(false); setPw(""); setCode(""); notify("2FA turned off.", "warning"); void loadLog(q); })}>
              Turn off 2FA
            </button>
          </div>
        )}
      </div>

      <div className="admin-card p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><LogOut className="h-5 w-5 text-accent" /> Sign out everywhere</h3>
        <p className="mt-2 text-sm text-text-primary/60">Ends every admin and partner session on every device, including this one. Use it if you think someone else got in.</p>
        <button type="button" className={`${btn} mt-4 border border-red-500/40 text-red-400`} disabled={busy}
          onClick={() => run(async () => { await signOutEverywhere(); notify("All sessions ended.", "success"); onSignedOut(); })}>
          Sign out all devices
        </button>
      </div>

      <div className="admin-card p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><Download className="h-5 w-5 text-accent" /> Backup</h3>
        <p className="mt-2 text-sm text-text-primary/60">Downloads a copy of your tournaments, teams, results, wallet balances and orders as one file. Passwords, 2FA keys and room passwords are left out. Do it before big changes, and keep the file private.</p>
        <button type="button" className={`${btn} mt-4 border border-accent text-accent`} disabled={busy}
          onClick={() => run(async () => { await downloadBackup(); notify("Backup downloaded.", "success"); })}>
          Download backup
        </button>
      </div>

      <div className="admin-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><ScrollText className="h-5 w-5 text-accent" /> Activity log</h3>
          <div className="flex gap-2">
            <input className={`${input} !w-48`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter, e.g. login" aria-label="Filter log" />
            <button type="button" className={`${btn} border border-accent text-accent`} onClick={() => loadLog(q)}>Search</button>
          </div>
        </div>
        <p className="mt-2 text-xs text-text-primary/50">Every login, failed login and change made from the admin or partner panel. Passwords are never recorded.</p>
        <div className="mt-3 max-h-[28rem] overflow-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="sticky top-0 bg-bg-primary text-text-primary/60"><tr><th className="p-2">When</th><th className="p-2">Who</th><th className="p-2">What</th><th className="p-2">Result</th><th className="p-2">From</th></tr></thead>
            <tbody>
              {log.length === 0 && <tr><td colSpan={5} className="p-4 text-text-primary/50">Nothing recorded yet.</td></tr>}
              {log.map((e, i) => (
                <tr key={i} className="border-t border-border/60">
                  <td className="whitespace-nowrap p-2 text-text-primary/70">{new Date(e.at).toLocaleString()}</td>
                  <td className="p-2">{e.role || e.actor}</td>
                  <td className="p-2 break-all">{e.action}{e.target ? <span className="text-text-primary/40"> · {e.target}</span> : null}{e.note ? <span className="text-text-primary/40"> ({e.note})</span> : null}</td>
                  <td className={`p-2 ${e.status >= 400 ? "text-red-400" : "text-green-400"}`}>{e.status || "-"}</td>
                  <td className="p-2 text-text-primary/50">{e.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
