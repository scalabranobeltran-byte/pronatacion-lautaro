import { AdminHead } from "@/components/admin/kit";
import { Promos } from "@/components/admin/promos";
import { requirePerm } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SWIM } from "@/lib/swim";
import type { Row } from "@/lib/types";
export default async function Page() {
  await requirePerm("promociones.gestionar"); const sb = await createClient(); const [p, g, a, pl, o, d] = await Promise.all([sb.from("promotions").select("*").order("created_at", { ascending: false }), sb.from("gift_cards").select("*").order("created_at", { ascending: false }), sb.from("activities").select("id,name,slug").order("sort"), sb.from("plans").select("id,name,activity_id,kind,price,active").order("sort"), sb.from("organizations").select("id,name"), sb.rpc("promotion_uses")]); const name = Object.fromEntries((a.data ?? []).map((x: Row) => [x.id, x.name]));
  return <><AdminHead title="Promociones">Si dos promociones no son compatibles, se aplica la más conveniente para el cliente.</AdminHead><Promos promos={(p.data ?? []).map((x: Row) => ({ ...x, uses: (d.data ?? []).find((k: Row) => k.promotion_id === x.id)?.uses ?? 0 }))} gifts={g.data ?? []} passes={(pl.data ?? []).filter((x: Row) => x.kind === "pase" && x.active && x.activity_id === a.data?.find((k: Row) => k.slug === SWIM)?.id).map((x: Row) => ({ id: x.id, name: x.name, price: x.price }))} opts={{ activities: (a.data ?? []).map((x: Row) => [x.id, x.name]), plans: (pl.data ?? []).map((x: Row) => [x.id, `${name[x.activity_id]}: ${x.name}`]), organizations: (o.data ?? []).map((x: Row) => [x.id, x.name]) }} /></>;
}
