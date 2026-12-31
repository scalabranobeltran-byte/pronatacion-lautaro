"use server";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { ENTITIES, parseEntity, type Entity, type EntityName } from "@/lib/admin/entities";
import { friendly } from "@/lib/errors";
import { dispatchNotifications } from "@/lib/notifications/dispatch";
import { firstError, gearSchema, groupPromoSchema, locationSchema } from "@/lib/schemas";
import { getMe } from "@/lib/auth";
import { createAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { SWIM } from "@/lib/swim";
import type { Result, Row } from "@/lib/types";
/* Cada acción usa la sesión de quien la ejecuta: el permiso lo decide PostgreSQL (RLS y require_perm). */
type E = { code?: string; message?: string } | null;
const done = (error: E, message: string, data?: unknown): Result<Row> => { if (error) return { ok: false, error: friendly(error) }; revalidatePath("/", "layout"); after(() => dispatchNotifications().catch(() => {})); return { ok: true, message, data: data as Row, ...((data as Row | null)?.conflicts?.length && { warn: true }) }; };
const rpc = async (fn: string, args: Row, msg: string | ((d: Row) => string)) => { const sb = await createClient(); const { data, error } = await sb.rpc(fn, args); return done(error, error ? "" : typeof msg === "string" ? msg : msg(data as Row), data); };

export async function saveEntity(name: EntityName, id: string | null, input: Row): Promise<Result<Row>> {
  if (!Object.hasOwn(ENTITIES, name)) return { ok: false, error: "Registro no válido." };
  let row: Row; try { row = parseEntity(name, input); } catch (e) { return { ok: false, error: (e as Error).message }; }
  const sb = await createClient();
  if (name === "promotions" && row.code) row.code = row.code.toUpperCase();
  if (name === "organizations") row.join_code = row.join_code.toUpperCase();
  if (name === "gift_cards") { row.code = (row.code || "GIFT-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12)).toUpperCase(); if (id) { delete row.initial_amount; delete row.code; } else row.balance = row.initial_amount; }
  if (name === "courses") { const { data } = await sb.from("plans").select("activity_id").eq("id", row.plan_id).maybeSingle(); row.activity_id = data?.activity_id; }
  if (name === "org_members") { if (id) delete row.organization_id; else row.status = "pendiente"; }
  if (name === "org_payments") row.period = row.period.slice(0, 8) + "01";
  if (name === "schedules" && row.end_time <= row.start_time || name === "courses" && row.end_time <= row.start_time) return { ok: false, error: "La hora de término debe ser posterior al inicio." };
  const q = id ? sb.from(name).update(row).eq("id", id) : sb.from(name).insert(row);
  const { data, error } = await q.select("id").maybeSingle();
  if (!error && !data) return { ok: false, error: "No tienes permiso para guardar este registro." };
  if (!error && name === "schedules" && id) { const s = await sb.rpc("sync_schedule", { p_schedule: id }); if (!s.error) return done(null, syncMsg(s.data), { ...data, conflicts: s.data.conflicts }); }
  return done(error, "Guardado.", data);
}
const syncMsg = (d: Row) => `Horario aplicado: ${d.created} sesiones actualizadas.${d.kept ? ` ${d.kept} con reservas no se modificaron; ajústalas en Control de carriles.` : ""}${crossMsg(d.conflicts)}`;
/** Dos actividades no pueden usar el mismo carril a la vez: explica dónde está el cruce y cómo resolverlo. */
const crossMsg = (l?: Row[]) => { if (!l?.length) return ""; const lanes = [...new Set(l.map((c) => c.lane).filter(Boolean))].sort(), f = String(l[0].date).split("-"); return ` ${l.length} ${l.length === 1 ? "sesión quedó" : "sesiones quedaron"} sin cupos${lanes.length ? ` porque otra actividad usa ${lanes.length > 1 ? "los carriles" : "el carril"} ${lanes.join(", ")} a esa hora` : " por un cruce de horario"} (desde el ${f[2]}-${f[1]}). Elige otro carril o libéralo en Calendario → Horarios y vuelve a guardar.`; };
export async function deleteEntity(name: EntityName, id: string): Promise<Result<Row>> {
  if (!Object.hasOwn(ENTITIES, name) || !(ENTITIES[name] as Entity).canDelete) return { ok: false, error: "Este registro no se puede eliminar." };
  const sb = await createClient(); const { data, error } = await sb.from(name).delete().eq("id", id).select("id"); if (!error && !data?.length) return { ok: false, error: "No tienes permiso para eliminar este registro." }; return done(error, "Eliminado.");
}
export async function reviewPayment(i: { booking: string; action: "aprobar" | "rechazar" | "solicitar"; amount?: number; reference?: string; reason?: string; force?: boolean; method?: string }) { return rpc("review_payment", { p_booking: i.booking, p_action: i.action, p_amount: i.amount ?? null, p_reference: i.reference ?? null, p_reason: i.reason ?? null, p_force: !!i.force, p_method: i.method ?? null }, { aprobar: "Pago aprobado. La reserva quedó confirmada.", rechazar: "Pago rechazado. Los cupos fueron liberados.", solicitar: "Se solicitó un nuevo comprobante." }[i.action]); }
export async function checkIn(token: string): Promise<Result<Row>> { const sb = await createClient(); const { data, error } = await sb.rpc("check_in", { p_token: String(token).slice(0, 200) }); return error ? { ok: false, error: friendly(error) } : { ok: true, data }; }
export async function markAttendance(ticket: string, session: string, present: boolean) { return rpc("mark_attendance", { p_ticket: ticket, p_session: session, p_present: present }, "Asistencia actualizada."); }
export async function approveRental(id: string, lanes: number[], until: string, total: number, notes: string) { return rpc("approve_rental", { p_request: id, p_lanes: lanes, p_until: until, p_total: total, p_notes: notes || null }, (d) => `Arriendo aprobado: ${d.sessions} sesiones reservadas.`); }
export async function rejectRental(id: string, reason: string) { return rpc("reject_rental", { p_request: id, p_reason: reason }, "Solicitud rechazada."); }
export async function generateSessions(from: string, to: string) { return rpc("generate_sessions", { p_from: from, p_to: to }, (d) => `${d.created} sesiones publicadas.${d.conflicts.length ? ` ${d.conflicts.length} cruces de carril quedaron sin asignar (primero: ${d.conflicts[0].date} ${String(d.conflicts[0].time).slice(0, 5)}${d.conflicts[0].lane ? `, carril ${d.conflicts[0].lane}` : ""}).` : ""}`); }
export async function addSpecialDate(i: Row) { if (!i.date || !i.reason?.trim()) return { ok: false as const, error: "Indica la fecha y el motivo." }; return rpc("add_special_date", { p_date: i.date, p_kind: i.kind, p_start: i.start || null, p_end: i.end || null, p_reason: i.reason }, (d) => i.kind === "cierre" ? `Cierre registrado: ${d.blocked} sesiones bloqueadas y ${d.affected} reservas por contactar.` : "Feriado registrado."); }
export async function removeSpecialDate(id: string) { return rpc("remove_special_date", { p_id: id }, "Fecha eliminada."); }
export async function publishCourse(id: string, lanes: { lane: number; capacity: number }[]) { if (!lanes.length) return { ok: false as const, error: "Asigna al menos un carril con cupos." }; return rpc("publish_course", { p_course: id, p_lanes: lanes }, (d) => `Curso publicado con ${d.created} sesiones.`); }
export async function setMemberStatus(id: string, status: string) { return rpc("set_member_status", { p_member: id, p_status: status }, "Validación actualizada."); }
export async function setUserRole(id: string, role: string) { return rpc("set_user_role", { p_user: id, p_role: role }, "Rol actualizado."); }
const laneRow = (r: { lane: number; capacity: number; instructor?: string }) => { const l = Math.trunc(+r.lane), c = Math.trunc(+r.capacity); if (!(l >= 1 && l <= 6) || !(c >= 1 && c <= 200)) throw new Error("Indica un carril y una capacidad válidos."); return { lane_id: l, capacity: c, instructor_id: r.instructor || null }; };
/** Si alguien del equipo pierde su teléfono: borra su segundo paso y lo vuelve a activar al ingresar. */
export async function resetTwoStep(user: string): Promise<Result<Row>> {
  const me = await getMe(); if (me?.role !== "superadmin" || !me.verified) return { ok: false, error: "Solo un superadministrador puede hacerlo." };
  if (user === me.id) return { ok: false, error: "Pide a otro superadministrador que reinicie el tuyo." };
  const mfa = createAdmin().auth.admin.mfa, { data, error } = await mfa.listFactors({ userId: user }); if (error) return done(error, "");
  for (const f of data.factors) { const r = await mfa.deleteFactor({ id: f.id, userId: user }); if (r.error) return done(r.error, ""); }
  return done(null, "Listo. Al ingresar, esa persona activará de nuevo la verificación en su teléfono.");
}
export async function saveScheduleLanes(schedule: string, lanes: { lane: number; capacity: number; instructor?: string }[]): Promise<Result<Row>> {
  let rows; try { rows = lanes.map(laneRow); } catch (e) { return { ok: false, error: (e as Error).message }; }
  const sb = await createClient(); const del = await sb.from("schedule_lanes").delete().eq("schedule_id", schedule); if (del.error) return done(del.error, "");
  if (rows.length) { const { error } = await sb.from("schedule_lanes").insert(rows.map((r) => ({ ...r, schedule_id: schedule }))); if (error) return done(error, ""); }
  const { data, error } = await sb.rpc("sync_schedule", { p_schedule: schedule }); return done(error, error ? "" : syncMsg(data), data);
}
export async function saveSessionLane(session: string, i: { lane: number; capacity: number; instructor?: string }): Promise<Result<Row>> {
  let row; try { row = laneRow(i); } catch (e) { return { ok: false, error: (e as Error).message }; }
  const sb = await createClient(); const { data: has } = await sb.from("session_lanes").select("lane_id").eq("session_id", session).eq("lane_id", row.lane_id).maybeSingle();
  const { error } = has ? await sb.from("session_lanes").update({ capacity: row.capacity, instructor_id: row.instructor_id }).eq("session_id", session).eq("lane_id", row.lane_id) : await sb.from("session_lanes").insert({ session_id: session, ...row, period: "empty" });
  return done(error, "Carril actualizado para esta sesión.");
}
export async function removeSessionLane(session: string, lane: number) { const sb = await createClient(); const { error } = await sb.from("session_lanes").delete().eq("session_id", session).eq("lane_id", lane); return done(error, "Carril liberado."); }
export async function setSessionStatus(session: string, status: "programada" | "bloqueada") { const sb = await createClient(); const { data, error } = await sb.from("sessions").update({ status }).eq("id", session).select("id"); if (!error && !data?.length) return { ok: false as const, error: "No tienes permiso." }; return done(error, status === "bloqueada" ? "Sesión bloqueada: ya no recibe reservas." : "Sesión habilitada."); }
export async function createSession(i: Row): Promise<Result<Row>> {
  if (!i.activity_id || !i.date || !i.start_time || !i.end_time || i.end_time <= i.start_time) return { ok: false, error: "Revisa la actividad, la fecha y el horario." };
  const sb = await createClient(); const at = new Date().toISOString(); const { data, error } = await sb.from("sessions").insert({ activity_id: i.activity_id, date: i.date, start_time: i.start_time, end_time: i.end_time, starts_at: at, ends_at: at, is_manual: true, instructor_id: i.instructor_id || null }).select("id").maybeSingle(); return done(error, "Sesión creada. Ahora asigna sus carriles.", data);
}
const NUM = ["hold_minutes", "last_spots_threshold", "max_people_per_booking", "booking_horizon_days", "rental_max_per_lane", "double_block_max_gap_minutes", "cancel_hours_before", "reschedule_hours_before", "plan_session_hours_before", "checkin_minutes_before", "onsite_grace_minutes", "reminder_hours_before", "renewal_notice_days"];
const REQUIRED = ["hold_minutes", "onsite_grace_minutes", "last_spots_threshold", "max_people_per_booking", "booking_horizon_days", "rental_max_per_lane"];
export async function saveSettings(values: Row): Promise<Result<Row>> {
  const sb = await createClient();
  for (const [key, raw] of Object.entries(values)) {
    let value: unknown = null;
    if (key === "bank") { const b = raw as Row; const v = Object.fromEntries(["holder", "rut", "bank", "account_type", "account_number", "email"].map((k) => [k, String(b?.[k] ?? "").trim().slice(0, 120)])); const filled = Object.values(v).filter(Boolean).length; if (filled && filled < 6) return { ok: false, error: "Completa todos los datos bancarios, o déjalos todos vacíos." }; value = filled ? v : null; }
    else if (NUM.includes(key)) { if (raw === "" || raw === null) { if (REQUIRED.includes(key)) return { ok: false, error: "Hay parámetros obligatorios vacíos." }; } else { const n = Number(raw); if (!Number.isInteger(n) || n < 0 || n > 10000) return { ok: false, error: "Los parámetros numéricos deben ser enteros positivos." }; value = n; } }
    else if (typeof raw === "boolean") value = raw;
    else value = String(raw ?? "").trim().slice(0, 1000) || null;
    const { data, error } = await sb.from("settings").update({ value, updated_at: new Date().toISOString() }).eq("key", key).select("key"); if (error || !data?.length) return { ok: false, error: error ? friendly(error) : "No tienes permiso para cambiar la configuración." };
  }
  return done(null, "Configuración guardada.");
}
/** Promoción de grupo de nado libre. Solo cambia vigencia, duración, límites y si se ofrece; la fórmula vive en la base de datos. */
export async function saveGroupPromo(values: Row): Promise<Result<Row>> {
  const v = groupPromoSchema.safeParse(values); if (!v.success) return { ok: false, error: firstError(v.error) };
  const sb = await createClient(), { data: a } = await sb.from("activities").select("id").eq("slug", SWIM).maybeSingle(); if (!a) return { ok: false, error: "Nado libre no está disponible." };
  const { data: own } = await sb.from("plans").select("id").eq("activity_id", a.id).eq("kind", "pase"); if (v.data.plan_ids.some((id) => !own?.some((p: Row) => p.id === id))) return { ok: false, error: "La promoción solo aplica a pases de nado libre." };
  const { data: old } = await sb.from("promotions").select("id").eq("key", "nado-4x5").maybeSingle();
  const q = old ? sb.from("promotions").update(v.data).eq("id", old.id) : sb.from("promotions").insert({ ...v.data, key: "nado-4x5", name: "Pagan 4 y la quinta persona entra gratis", description: "Válida para pases de nado libre en una misma reserva.", type: "grupo_gratis", group_size: 5, activity_ids: [a.id] });
  const { data, error } = await q.select("id").maybeSingle(); if (!error && !data) return { ok: false, error: "No tienes permiso para cambiar promociones." };
  return done(error, v.data.active ? "Promoción guardada. Ya se ofrece en las fechas indicadas." : "Promoción guardada. No se ofrece a los clientes.");
}
export async function saveLocation(values: Row): Promise<Result<Row>> {
  const v = locationSchema.safeParse(values); if (!v.success) return { ok: false, error: firstError(v.error) };
  const sb = await createClient(); const { data, error } = await sb.from("settings").update({ value: v.data, updated_at: new Date().toISOString() }).eq("key", "contact").select("key");
  if (!error && !data?.length) return { ok: false, error: "No tienes permiso para cambiar la configuración." };
  if (!error) revalidatePath("/", "layout"); return done(error, "Ubicación y contacto actualizados en todo el sitio.");
}
/** Temporada de cursos: la función de la base valida, guarda y publica las sesiones de cada horario. */
export async function saveSeason(v: Row) { return rpc("save_season", { p: { active: !!v.active, name: String(v.name ?? ""), starts_on: v.starts_on || null, ends_on: v.ends_on || null } }, (d) => `Temporada guardada${v.active ? " y visible en el sitio" : ": los cursos quedaron ocultos del sitio"}. ${d.created} sesiones actualizadas.${d.kept ? ` ${d.kept} con reservas no se modificaron.` : ""}${crossMsg(d.conflicts)}`); }
export async function saveGear(values: Row): Promise<Result<Row>> {
  const v = gearSchema.safeParse(values); if (!v.success) return { ok: false, error: firstError(v.error) };
  const sb = await createClient(); const { data, error } = await sb.from("settings").update({ value: v.data, updated_at: new Date().toISOString() }).eq("key", "gear").select("key");
  if (!error && !data?.length) return { ok: false, error: "No tienes permiso para cambiar la configuración." }; return done(error, "Implementos actualizados en el sitio, las reservas y los correos.");
}
export async function togglePerm(role: string, permission: string, on: boolean): Promise<Result<Row>> { const sb = await createClient(); const { data, error } = on ? await sb.from("role_permissions").insert({ role, permission }).select("role") : await sb.from("role_permissions").delete().eq("role", role).eq("permission", permission).select("role"); if (!error && !data?.length) return { ok: false, error: "No tienes permiso." }; return done(error, "Permiso actualizado."); }
export async function handleMessage(id: string) { const sb = await createClient(); const { error } = await sb.from("contact_messages").update({ handled: true }).eq("id", id); return done(error, "Mensaje resuelto."); }
