"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";
import { clp, fmtShort } from "@/lib/utils";
const BLUE = "#0077B6", tick = { fontSize: 12, fill: "#52667A" };
const kfmt = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1).replace(".", ",")} M` : n >= 1000 ? `$${Math.round(n / 1000)} mil` : clp(n));
/** Una sola serie, un solo tono: el título nombra la medida y la tabla la hace accesible. */
export function BarsCard({ title, data, x, y, money, dates, horizontal, unit, className }: { title: string; data: Record<string, string | number>[]; x: string; y: string; money?: boolean; dates?: boolean; horizontal?: boolean; unit?: string; className?: string }) {
  const [table, setTable] = useState(false); const f = (v: number) => (money ? clp(v) : `${v}${unit ? " " + unit : ""}`), fx = (v: string) => (dates ? fmtShort(v) : v); const none = !data.some((d) => +d[y] > 0);
  return <Card className={`p-5 ${className ?? ""}`}><div className="mb-4 flex items-center justify-between"><h2 className="font-extrabold">{title}</h2><button className="h-9 rounded-lg px-2 text-[13px] font-bold text-sport" onClick={() => setTable(!table)}>{table ? "Ver gráfico" : "Ver tabla"}</button></div>
    {none ? <p className="grid h-60 place-items-center text-soft">Sin datos en este periodo.</p> : table ? <div className="h-60 overflow-y-auto"><table className="w-full text-sm"><tbody className="divide-y">{data.map((d) => <tr key={d[x]}><td className="py-2">{fx(String(d[x]))}</td><td className="text-right font-bold">{f(+d[y])}</td></tr>)}</tbody></table></div>
      : <div className="h-60" role="img" aria-label={title}><ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 240 }}><BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ left: 0, right: 12, top: 4, bottom: 0 }} barCategoryGap={horizontal ? 10 : 2}>
        <CartesianGrid stroke="#E6ECF1" vertical={!!horizontal} horizontal={!horizontal} />
        {horizontal ? <><XAxis type="number" tick={tick} axisLine={false} tickLine={false} allowDecimals={false} tickFormatter={money ? kfmt : undefined} /><YAxis type="category" dataKey={x} width={120} tick={tick} axisLine={false} tickLine={false} /></> : <><XAxis dataKey={x} tick={tick} axisLine={{ stroke: "#C6D2DD" }} tickLine={false} tickFormatter={fx} minTickGap={24} /><YAxis width={58} tick={tick} axisLine={false} tickLine={false} allowDecimals={false} tickFormatter={money ? kfmt : undefined} /></>}
        <Tooltip cursor={{ fill: "#EAF3F9" }} content={({ active, payload }) => active && payload?.length ? <div className="rounded-xl border bg-white px-3 py-2 text-sm shadow-lift"><p className="text-soft">{fx(String(payload[0].payload[x]))}</p><p className="font-extrabold text-navy">{f(+payload[0].value!)}</p></div> : null} />
        <Bar dataKey={y} fill={BLUE} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} /></BarChart></ResponsiveContainer></div>}</Card>;
}
export function RangeForm({ from, to, children }: { from: string; to: string; children?: React.ReactNode }) { return <form className="flex flex-wrap items-end gap-2">{([["desde", "Desde", from], ["hasta", "Hasta", to]] as const).map(([n, l, v]) => <label key={n} className="text-[13px] font-bold text-soft">{l}<input type="date" name={n} defaultValue={v} className="mt-1 block h-11 min-h-0! rounded-xl border border-[#C6D2DD] bg-white px-3 text-sm text-ink" /></label>)}<button className="h-11 rounded-xl bg-navy px-4 text-sm font-bold text-white">Aplicar</button>{children}</form>; }
