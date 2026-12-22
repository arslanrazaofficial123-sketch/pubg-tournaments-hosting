"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, KeyRound, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { getNotifications, markNotificationsRead, type NotificationFeed } from "@/services/api/notifications";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push";

function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (!t) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/** Match ID / password and other alerts, plus the switch that turns on phone notifications. */
export function NotificationCenter({ className }: { className?: string }) {
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [push, setPush] = useState<PushState>("off");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const f = await getNotifications();
      if (mounted.current) setFeed(f);
    } catch {
      /* the bell simply stays empty when the server cannot be reached */
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    getPushState().then((s) => mounted.current && setPush(s)).catch(() => {});
    const id = setInterval(load, 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      setPush(push === "on" ? await disablePush() : await enablePush());
    } catch {
      setError("Could not change phone notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const readAll = async () => {
    try { await markNotificationsRead(); } catch { /* ignore */ }
    void load();
  };

  const unread = feed?.unread ?? 0;

  return (
    <section className={cn("rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5", className)} aria-label="Notifications">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold text-text-primary sm:text-lg">
          {unread > 0 ? <BellRing className="h-5 w-5 shrink-0 text-accent" /> : <Bell className="h-5 w-5 shrink-0 text-accent" />}
          Notifications
          {unread > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-bg-primary">{unread}</span>}
        </h2>
        {unread > 0 && (
          <button type="button" onClick={readAll} className="cursor-pointer text-xs font-semibold text-accent hover:underline">
            Mark all as read
          </button>
        )}
      </div>

      {push !== "unsupported" && push !== "server-off" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-text-primary/70 sm:text-sm">
            <Smartphone className="h-4 w-4 shrink-0 text-accent" />
            <span>
              {push === "on" ? "Phone notifications are ON. The Room ID & Password will pop up on this phone."
                : push === "denied" ? "Notifications are blocked in your browser settings. Allow them for this site to get the Room ID on your phone."
                : "Turn on phone notifications to get the Room ID & Password the moment it is shared."}
            </span>
          </div>
          {push !== "denied" && (
            <button
              type="button"
              onClick={toggle}
              disabled={busy}
              className={cn(
                "min-h-[40px] shrink-0 cursor-pointer rounded-full px-4 text-xs font-bold uppercase tracking-wider transition-opacity disabled:opacity-60",
                push === "on" ? "border border-white/15 text-text-primary/80" : "bg-accent text-bg-primary",
              )}
            >
              {busy ? "Please wait..." : push === "on" ? "Turn off" : "Turn on"}
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-400" role="alert">{error}</p>}

      <ul className="mt-3 space-y-2">
        {!feed && <li className="text-sm text-text-primary/50">Loading...</li>}
        {feed && feed.items.length === 0 && (
          <li className="text-sm text-text-primary/50">No notifications yet. Your Room ID & Password will appear here, and on WhatsApp and email, when a match goes live.</li>
        )}
        {feed?.items.map((n) => (
          <li key={n.id}>
            <Link
              href={n.url || "/dashboard"}
              className={cn(
                "block rounded-xl border p-3 transition-colors hover:border-accent/40",
                n.read ? "border-white/10 bg-transparent" : "border-accent/40 bg-accent/10",
              )}
            >
              <div className="flex items-start gap-2">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-text-primary">{n.title}</p>
                  <p className="break-words text-xs text-text-primary/70 sm:text-sm">{n.body}</p>
                  <p className="mt-1 text-[10px] uppercase tracking-wider text-text-primary/40">{timeAgo(n.createdAt)}</p>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
