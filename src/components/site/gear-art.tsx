import { useId } from "react";
import type { GearIcon } from "@/lib/gear";
/* Ilustraciones propias. Una sola paleta (azul marino, azul deportivo y turquesa) y la misma luz desde arriba a la izquierda. */
const NAVY = "#062B49", DEEP = "#0B3A61", SPORT = "#0077B6", AQUA = "#00B4D8", ICE = "#8FE3F5", FOAM = "#DDF5FB";
type Art = (p: { g: (k: string) => string }) => React.ReactNode;

const Gorro: Art = ({ g }) => <>
  <path d="M42 103C35 54 72 19 124 19c50 0 82 33 81 78 0 15-3 29-9 41-3 6-10 8-16 4-10-7-20-10-31-9-10 1-15 7-23 9-13 3-23-4-28-14-14-3-27-8-42-13-8-3-13-5-14-12Z" fill={g("aqua")} />
  <path d="M124 19c50 0 82 33 81 78 0 15-3 29-9 41-3 6-10 8-16 4-4-3-8-5-12-6 20-34 16-86-44-117Z" fill={SPORT} opacity=".5" />
  <path d="M44 83c50-26 108-22 161 6 0 11-1 21-4 30C150 88 92 80 42 103c-1-7 0-14 2-20Z" fill={g("navy")} />
  <path d="M43 93c52-23 110-18 160 13" fill="none" stroke={AQUA} strokeWidth="3.500" strokeLinecap="round" />
  <path d="M46 107c17 6 34 11 52 14 4 11 12 17 25 14 9-2 14-8 25-9 13-1 24 3 36 11 3 2 5 2 7-1" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".65" />
  <path d="M66 62c8-14 21-24 37-28" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" opacity=".85" /><path d="M118 32h5" stroke="#fff" strokeWidth="9" strokeLinecap="round" opacity=".85" />
  <g fill="none" stroke="#fff" strokeWidth="4.500" strokeLinecap="round"><path d="M136 48c6-6 11-6 17 0s11 6 17 0" /><path d="M143 60c5-5 9-5 14 0s9 5 14 0" opacity=".7" /></g>
</>;
const Lentes: Art = ({ g }) => <>
  <g fill="none" strokeLinecap="round"><path d="M27 84C8 40 62 20 120 20s112 20 93 64" stroke={g("navy")} strokeWidth="10" /><path d="M35 78c-6-28 40-41 85-41s91 13 85 41" stroke={DEEP} strokeWidth="6" opacity=".35" /><path d="M31 62c10-22 48-34 89-34" stroke={AQUA} strokeWidth="2.600" /></g>
  <path d="M100 88c12-8 28-8 40 0" fill="none" stroke={g("navy")} strokeWidth="10" strokeLinecap="round" />
  {[false, true].map((r) => <g key={String(r)} transform={r ? "translate(240 0) scale(-1 1)" : undefined}>
    <rect x="13" y="78" width="26" height="24" rx="7" fill={NAVY} /><path d="M19 86v8M26 86v8" stroke={AQUA} strokeWidth="2.600" strokeLinecap="round" />
    <path d="M28 88c0-17 17-27 43-27 25 0 41 9 41 25 0 9-4 15-9 22-8 12-18 22-38 22-23 0-37-19-37-42Z" fill={ICE} />
    <path d="M34 88c0-13 14-21 37-21 22 0 35 7 35 19 0 7-3 12-8 19-7 10-16 19-33 19-19 0-31-16-31-36Z" fill={g("navy")} />
    <path d="M42 88c0-9 11-14 29-14 17 0 27 5 27 13 0 5-3 9-7 14-6 9-13 15-26 15-14 0-23-12-23-28Z" fill={g("lens")} />
    <path d={r ? "M86 82c-6-2-13-3-20-2" : "M51 90c1-6 7-9 16-9"} fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".92" />
    <path d={r ? "M58 106c10 3 20-1 26-9" : "M62 108c11 1 19-4 25-12"} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".5" />
  </g>)}
</>;
const Sandalia = ({ g, flip }: { g: (k: string) => string; flip?: boolean }) => <g transform={flip ? "translate(163 78) rotate(14) scale(-1 1)" : "translate(80 80) rotate(-14)"}>
  <path d="M-2-62c19-1 30 13 30 33 0 15-7 24-7 38 0 13 6 19 5 33-1 15-12 23-26 23s-25-9-26-24c-1-14 4-22 2-37-2-13-9-20-8-35 2-19 13-30 30-31Z" fill={NAVY} transform="translate(4 6)" opacity=".9" />
  <path d="M-2-62c19-1 30 13 30 33 0 15-7 24-7 38 0 13 6 19 5 33-1 15-12 23-26 23s-25-9-26-24c-1-14 4-22 2-37-2-13-9-20-8-35 2-19 13-30 30-31Z" fill={g("aqua")} />
  <g fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" opacity=".5"><path d="M-14 36c5-4 9-4 14 0s9 4 14 0" /><path d="M-14 46c5-4 9-4 14 0s9 4 14 0" /><path d="M-8-50c4-2 9-2 13 0" /></g>
  <path d="M-1-38C-20-30-27-14-25 12M-1-38C19-32 27-16 23 11" fill="none" stroke={NAVY} strokeWidth="12" strokeLinecap="round" />
  <path d="M-6-32c-10 7-15 18-16 32" fill="none" stroke={AQUA} strokeWidth="2.600" strokeLinecap="round" /><path d="M7-31c8 6 12 15 13 28" fill="none" stroke={AQUA} strokeWidth="2.600" strokeLinecap="round" />
  <circle cx="-1" cy="-39" r="6.500" fill={ICE} />
</g>;
const Sandalias: Art = ({ g }) => <><Sandalia g={g} /><Sandalia g={g} flip /></>;
const Traje: Art = ({ g }) => <>
  <path d="M84 20c2 20 8 34 14 42-4 22-14 42-18 66 16 2 29 9 40 22 11-13 24-20 40-22-4-24-14-44-18-66 6-8 12-22 14-42h-13c-1 18-9 30-23 30S98 38 97 20Z" fill={g("aqua")} />
  <path d="M98 62c-4 22-14 42-18 66 6 1 12 2 17 5 2-26 6-48 3-68Zm44 0c4 22 14 42 18 66-6 1-12 2-17 5-2-26-6-48-3-68Z" fill={g("navy")} />
  <path d="M84 20c2 20 8 34 14 42M156 20c-2 20-8 34-14 42" fill="none" stroke={NAVY} strokeWidth="4" strokeLinecap="round" /><path d="M110 64c-2 14-3 28-2 42" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".7" />
  <path d="M100 112c7-6 13-6 20 0s13 6 20 0" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".75" />
</>;
const Toalla: Art = ({ g }) => <>
  <rect x="42" y="96" width="156" height="36" rx="14" fill={g("navy")} /><rect x="48" y="62" width="144" height="40" rx="16" fill={g("aqua")} /><rect x="56" y="30" width="128" height="38" rx="16" fill={FOAM} />
  <path d="M56 49c0-11 7-19 16-19h12v38H72c-9 0-16-8-16-19Z" fill={ICE} /><g fill="none" strokeWidth="4.500" strokeLinecap="round"><path d="M154 33v32M164 33v32" stroke={AQUA} /><path d="M154 65v34M164 65v34" stroke="#fff" opacity=".75" /><path d="M154 99v30M164 99v30" stroke={AQUA} /></g><path d="M66 82h70" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".6" />
</>;
const Botella: Art = ({ g }) => <>
  <rect x="103" y="12" width="34" height="18" rx="6" fill={g("navy")} /><path d="M99 30h42c4 12 15 16 15 32v74c0 10-7 16-17 16h-38c-10 0-17-6-17-16V62c0-16 11-20 15-32Z" fill={FOAM} /><path d="M84 78c12-8 24-8 36 0s24 8 36 0v58c0 10-7 16-17 16h-38c-10 0-17-6-17-16Z" fill={g("aqua")} />
  <path d="M97 62v66" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".8" /><path d="M99 30h42" stroke={NAVY} strokeWidth="6" strokeLinecap="round" /><path d="M84 104h72v22H84z" fill={NAVY} opacity=".88" /><path d="M108 115c4-4 8-4 12 0s8 4 12 0 8-4 12 0" fill="none" stroke={ICE} strokeWidth="3.500" strokeLinecap="round" />
</>;
const ART: Record<GearIcon, Art> = { gorro: Gorro, lentes: Lentes, sandalias: Sandalias, traje: Traje, toalla: Toalla, botella: Botella };

/** Ilustración decorativa: el nombre del implemento siempre va en texto junto a ella. */
export function GearArt({ icon, className }: { icon: GearIcon; className?: string }) {
  const id = useId(), g = (k: string) => `url(#${id}${k})`, Draw = ART[icon] ?? Gorro;
  return (
    <svg viewBox="0 0 240 170" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}aqua`} x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stopColor="#3FD0EC" /><stop offset=".55" stopColor={AQUA} /><stop offset="1" stopColor="#0093C4" /></linearGradient>
        <linearGradient id={`${id}navy`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0F4A7A" /><stop offset="1" stopColor={NAVY} /></linearGradient>
        <linearGradient id={`${id}lens`} x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stopColor={ICE} /><stop offset=".5" stopColor={AQUA} /><stop offset="1" stopColor={SPORT} /></linearGradient>
      </defs>
      <ellipse cx="120" cy="157" rx="74" ry="7" fill={NAVY} opacity=".09" /><g data-art><Draw g={g} /></g>
    </svg>
  );
}
