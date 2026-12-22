"use client";

import { useState } from "react";
import { DROP_MAP_NAMES, type DropMapName, type DropPoint, type OtherTeamDrops, type TeamDrops } from "@/services/api/production";
import { Panel } from "./ProductionShell";

export const MAP_IMAGE: Record<DropMapName, string> = {
  Erangel: "/maps/erangel.jpg",
  Miramar: "/maps/miramar.jpg",
  Rondo: "/maps/rondo.jpg",
};

export interface MapMarker {
  key: string;
  name: string;
  tag?: string;
  logo?: string;
  x: number;
  y: number;
  /** the team that is marking right now / the one picked in the history */
  highlight?: boolean;
}

function initials(m: { name: string; tag?: string }): string {
  return (m.tag || m.name).replace(/\s+/g, "").slice(0, 3).toUpperCase();
}

function Pin({ m, big }: { m: MapMarker; big: boolean }) {
  const size = m.highlight ? (big ? 46 : 30) : big ? 32 : 20;
  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: size, height: size, transform: "translate(-50%, -50%)", zIndex: m.highlight ? 5 : 2 }}
    >
      {m.highlight && <span className="absolute inset-[-6px] animate-ping rounded-full border-2 border-accent/80" />}
      <div
        className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-black/85 ${
          m.highlight ? "border-[3px] border-accent shadow-[0_0_14px_rgba(242,184,75,.9)]" : "border-2 border-white/70"
        }`}
      >
        {m.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.logo} alt="" className="h-full w-full object-contain p-[2px]" draggable={false} />
        ) : (
          <span className="font-bold text-white" style={{ fontSize: Math.max(8, size * 0.32) }}>{initials(m)}</span>
        )}
      </div>
      {big && (
        <span className="absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-accent px-1.5 py-px text-[10px] font-extrabold uppercase text-black">
          {(m.tag || m.name).slice(0, 12)}
        </span>
      )}
    </div>
  );
}

/** The map picture with markers on it. Clicking/tapping it calls onPick with the spot (0..1). */
export function MapCanvas({
  map,
  markers,
  onPick,
  zoom = 1,
  className = "",
  labels = true,
}: {
  map: DropMapName;
  markers: MapMarker[];
  onPick?: (p: DropPoint) => void;
  zoom?: number;
  className?: string;
  labels?: boolean;
}) {
  return (
    <div
      className={`relative aspect-square select-none overflow-hidden rounded-xl border border-border bg-black bg-cover bg-center ${onPick ? "cursor-crosshair" : ""} ${className}`}
      style={{ backgroundImage: `url(${MAP_IMAGE[map]})`, width: `${zoom * 100}%` }}
      onClick={
        onPick
          ? (e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const x = (e.clientX - r.left) / r.width;
              const y = (e.clientY - r.top) / r.height;
              if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onPick({ x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 });
            }
          : undefined
      }
    >
      {markers.map((m) => (
        <Pin key={m.key} m={m} big={labels} />
      ))}
    </div>
  );
}

function MapTabs({ value, onChange, has }: { value: DropMapName; onChange: (m: DropMapName) => void; has: (m: DropMapName) => boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {DROP_MAP_NAMES.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
            value === m ? "border-accent bg-accent/15 text-accent" : "border-border text-text-primary/60 hover:border-accent/60"
          }`}
        >
          {m} {has(m) ? <span className="text-accent">✓</span> : <span className="text-text-primary/30">—</span>}
        </button>
      ))}
    </div>
  );
}

function ZoomBar({ zoom, setZoom }: { zoom: number; setZoom: (z: number) => void }) {
  return (
    <div className="flex items-center gap-1 text-xs text-text-primary/60">
      <span className="mr-1">Zoom</span>
      {[1, 2, 3].map((z) => (
        <button
          key={z}
          type="button"
          onClick={() => setZoom(z)}
          className={`cursor-pointer rounded-lg border px-2.5 py-1 font-semibold ${zoom === z ? "border-accent bg-accent/15 text-accent" : "border-border hover:border-accent/60"}`}
        >
          {z}×
        </button>
      ))}
    </div>
  );
}

/** "03 Drop locations": the team taps its landing spot on each map, and sees where the other teams have marked. */
export function DropMapPicker({
  value,
  onChange,
  others,
  own,
  disabled = false,
}: {
  value: TeamDrops;
  onChange: (d: TeamDrops) => void;
  others: OtherTeamDrops[];
  own: { name: string; tag?: string; logo?: string };
  disabled?: boolean;
}) {
  const [map, setMap] = useState<DropMapName>("Erangel");
  const [zoom, setZoom] = useState(1);

  const markers: MapMarker[] = [];
  others.forEach((t, i) => {
    const d = t.drops[map];
    if (d) markers.push({ key: `o${i}`, name: t.teamName, tag: t.teamTag, logo: t.teamLogo, x: d.x, y: d.y });
  });
  const mine = value[map];
  if (mine) markers.push({ key: "me", name: own.name || "Your team", tag: own.tag, logo: own.logo, x: mine.x, y: mine.y, highlight: true });
  const otherCount = others.filter((t) => t.drops[map]).length;
  const doneCount = DROP_MAP_NAMES.filter((m) => value[m]).length;

  return (
    <Panel>
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-accent">03</span>
          <h2 className="text-lg font-semibold text-text-primary">Drop locations</h2>
        </div>
        <span className="rounded-full border border-border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-text-primary/50">
          {doneCount}/{DROP_MAP_NAMES.length} maps marked
        </span>
      </div>
      <p className="mb-4 text-sm text-text-primary/50">
        Pick a map and tap the exact spot where your team will land. Tap again to move it. Teams that already marked a spot are shown on the map.
      </p>

      <MapTabs value={map} onChange={setMap} has={(m) => !!value[m]} />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <ZoomBar zoom={zoom} setZoom={setZoom} />
        <div className="flex items-center gap-3 text-xs">
          <span className="text-text-primary/50">
            {mine ? "Your spot is set" : "Tap the map to set your spot"} · {otherCount} other {otherCount === 1 ? "team" : "teams"} here
          </span>
          {mine && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                const next = { ...value };
                delete next[map];
                onChange(next);
              }}
              className="cursor-pointer font-semibold text-red-400 hover:text-red-300"
            >
              Remove my spot
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 max-h-[75vh] overflow-auto rounded-xl border border-border/60 bg-black/40">
        <MapCanvas
          map={map}
          markers={markers}
          zoom={zoom}
          labels={zoom > 1 || markers.length <= 8}
          onPick={disabled ? undefined : (p) => onChange({ ...value, [map]: p })}
        />
      </div>
    </Panel>
  );
}

/** Read-only overview for the organizer: every team's spot on one map, one team can be highlighted. */
export function DropOverview({
  teams,
  focus,
  onFocus,
}: {
  teams: Array<{ id: string; teamName: string; teamTag?: string; teamLogo: string; drops?: TeamDrops }>;
  focus: { map: DropMapName; teamId: string } | null;
  onFocus: (f: { map: DropMapName; teamId: string } | null) => void;
}) {
  const [map, setMapState] = useState<DropMapName>(focus?.map ?? "Erangel");
  const [zoom, setZoom] = useState(1);
  const activeMap = focus?.map ?? map;
  const setMap = (m: DropMapName) => {
    setMapState(m);
    if (focus && focus.map !== m) onFocus(null);
  };

  const markers: MapMarker[] = [];
  teams.forEach((t) => {
    const d = t.drops?.[activeMap];
    if (d) markers.push({ key: t.id, name: t.teamName, tag: t.teamTag, logo: t.teamLogo, x: d.x, y: d.y, highlight: focus?.teamId === t.id });
  });
  const marked = markers.length;
  const counts = (m: DropMapName) => teams.filter((t) => t.drops?.[m]).length;

  return (
    <Panel>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Drop locations</p>
          <h2 className="mt-1 text-lg font-semibold text-text-primary">Where every team lands</h2>
        </div>
        <span className="text-xs text-text-primary/50">
          {marked} of {teams.length} teams marked on {activeMap}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {DROP_MAP_NAMES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMap(m)}
            className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
              activeMap === m ? "border-accent bg-accent/15 text-accent" : "border-border text-text-primary/60 hover:border-accent/60"
            }`}
          >
            {m} <span className="text-text-primary/50">· {counts(m)}</span>
          </button>
        ))}
        {focus && (
          <button type="button" onClick={() => onFocus(null)} className="cursor-pointer px-2 text-xs font-semibold text-accent underline underline-offset-4">
            Clear highlight ×
          </button>
        )}
      </div>
      <div className="mt-3">
        <ZoomBar zoom={zoom} setZoom={setZoom} />
      </div>
      <div className="mt-3 max-h-[80vh] overflow-auto rounded-xl border border-border/60 bg-black/40">
        <MapCanvas map={activeMap} markers={markers} zoom={zoom} labels={zoom > 1 || markers.length <= 10} />
      </div>
    </Panel>
  );
}
