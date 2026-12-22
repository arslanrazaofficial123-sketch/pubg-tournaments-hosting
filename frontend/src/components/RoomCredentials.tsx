"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Lock } from "lucide-react";
import { RevealGate } from "@/components/RevealGate";
import { cn } from "@/lib/utils";

interface RoomMatch {
  id: string;
  tournamentId: string;
  roomId?: string;
  roomPassword?: string;
  revealAt?: string;
  locked?: boolean;
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard can be blocked (http, old browser): select the text instead */
      const el = document.getElementById(`rc-${label}-${value}`);
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="min-w-0 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
      <span className="block text-[10px] font-bold uppercase tracking-widest text-emerald-300/70">{label}</span>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span id={`rc-${label}-${value}`} className="min-w-0 break-all font-mono text-xl font-extrabold text-emerald-300 sm:text-2xl">{value}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label}`}
          className={cn(
            "flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors",
            copied ? "border-emerald-400 bg-emerald-400/20 text-emerald-300" : "border-white/15 bg-white/5 text-text-primary/70 hover:border-accent/50 hover:text-accent",
          )}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

/**
 * The Room ID + Password block of a match: locked note / live timer before the reveal,
 * big copyable boxes once it is out, and a clear "you will be notified" message if it is not shared yet.
 */
export function RoomCredentials({ match, canShow }: { match: RoomMatch; canShow: boolean }) {
  if (match.revealAt && match.locked) {
    return <RevealGate revealAt={match.revealAt} tournamentId={match.tournamentId} matchId={match.id} />;
  }

  if (canShow && (match.roomId || match.roomPassword)) {
    return (
      <div className="col-span-2 mt-1 sm:col-span-4">
        <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300/80">
          <KeyRound className="h-3.5 w-3.5" /> Room details are live
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {match.roomId && <CopyField label="Room ID" value={match.roomId} />}
          {match.roomPassword && <CopyField label="Password" value={match.roomPassword} />}
        </div>
      </div>
    );
  }

  return (
    <div className="col-span-2 mt-1 sm:col-span-4">
      <span className="inline-flex max-w-full items-start gap-1.5 rounded border border-yellow-500/20 bg-yellow-500/10 px-2.5 py-1.5 text-[10px] font-bold uppercase leading-snug tracking-wider text-yellow-400">
        <Lock className="mt-0.5 h-3 w-3 shrink-0" />
        <span>Room ID &amp; password not shared yet. You will get it here, on WhatsApp, by email and as a phone notification.</span>
      </span>
    </div>
  );
}
