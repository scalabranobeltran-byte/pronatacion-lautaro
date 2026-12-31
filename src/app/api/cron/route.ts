import { timingSafeEqual } from "node:crypto";
import { dispatchNotifications } from "@/lib/notifications/dispatch";
import { createAdmin } from "@/lib/supabase/admin";
export const maxDuration = 60;
/** Llamar cada 1–5 minutos (pg_cron + pg_net, Vercel Cron o similar) con Authorization: Bearer CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET, got = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${secret}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return new Response("No autorizado", { status: 401 });
  const sb = createAdmin();
  const { data: expired } = await sb.rpc("expire_holds"); await sb.rpc("enqueue_reminders");
  return Response.json({ expired, ...(await dispatchNotifications()) });
}
