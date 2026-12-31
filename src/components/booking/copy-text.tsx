"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
export async function copyText(t: string) { try { await navigator.clipboard.writeText(t); return true; } catch { const a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;opacity:0"; document.body.append(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; } }
export function CopyText({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" aria-label={ok ? "Copiado" : label} onClick={async () => { if (await copyText(text)) { setOk(true); setTimeout(() => setOk(false), 2000); } }} className="grid size-11 shrink-0 place-items-center rounded-xl text-sport hover:bg-white">{ok ? <Check className="size-5 text-ok" /> : <Copy className="size-5" />}</button>;
}
