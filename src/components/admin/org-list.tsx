"use client";
import Link from "next/link";
import { Button } from "@/components/ui";
import type { Row } from "@/lib/types";
import { Manager } from "./kit";
export const OrgList = ({ rows }: { rows: Row[] }) => <Manager entity="organizations" rows={rows} addLabel="Agregar organización" extra={(r) => <Button asChild size="sm" variant="outline"><Link href={`/admin/convenios/${r.id}`}>Abrir</Link></Button>} cols={[{ key: "name", label: "Organización", strong: true, sub: "rut" }, { key: "contact_name", label: "Contacto", sub: "contact_email" }, { key: "members", label: "Validados" }, { key: "pending", label: "Pendientes" }, { key: "starts_on", label: "Desde", kind: "date" }, { key: "ends_on", label: "Hasta", kind: "date" }, { key: "payroll_deduction", label: "Planilla", kind: "bool" }, { key: "active", label: "Activo", kind: "bool" }]} />;
