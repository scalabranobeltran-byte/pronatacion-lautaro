"use client";
import { useState } from "react";
import type { Row } from "@/lib/types";
import { DataTable, Tabs, type Col } from "./kit";
const C: Record<string, [string, Col[]]> = {
  ingresos: ["Ingresos", [{ key: "code", label: "Reserva", strong: true, sub: "contact_name" }, { key: "reviewed_at", label: "Aprobado", kind: "datetime" }, { key: "activity", label: "Actividad" }, { key: "method", label: "Medio", kind: "method" }, { key: "bank_reference", label: "Referencia" }, { key: "amount", label: "Monto", kind: "clp" }]],
  reservas: ["Reservas", [{ key: "code", label: "Código", strong: true, sub: "contact_name" }, { key: "created_at", label: "Creada", kind: "datetime" }, { key: "activity", label: "Actividad" }, { key: "plan", label: "Plan" }, { key: "period_start", label: "Desde", kind: "date" }, { key: "people", label: "Personas" }, { key: "source", label: "Origen", kind: "source" }, { key: "status", label: "Estado", kind: "status" }, { key: "discount", label: "Descuento", kind: "clp" }, { key: "total", label: "Total", kind: "clp" }]],
  asistencia: ["Asistencia", [{ key: "date", label: "Fecha", kind: "date", strong: true }, { key: "start_time", label: "Hora" }, { key: "activity", label: "Actividad" }, { key: "participant_name", label: "Persona", sub: "code" }, { key: "checked_at", label: "Ingreso", kind: "datetime" }]],
  ocupacion: ["Ocupación por carril", [{ key: "activity", label: "Actividad", strong: true }, { key: "hour", label: "Horario" }, { key: "sessions", label: "Sesiones" }, { key: "capacity", label: "Cupos" }, { key: "taken", label: "Inscritos" }, { key: "pct", label: "Ocupación %" }]],
};
export function Reports({ data, period }: { data: Record<string, Row[]>; period: string }) { const [t, setT] = useState("ingresos"); return <><Tabs value={t} onChange={setT} items={Object.entries(C).map(([k, [l]]) => [k, l])} /><DataTable key={t} name={`${t}_${period}`} rows={data[t]} cols={C[t][1]} empty="Sin datos en este periodo." /></>; }
