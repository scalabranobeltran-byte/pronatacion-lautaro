import { notFound } from "next/navigation";
import Link from "next/link";
import { AdminHead } from "@/components/admin/kit";
import { OrgPanel } from "@/components/admin/org-panel";
import { loadOrg } from "@/lib/admin/org";
import { requirePerm } from "@/lib/auth";
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) { await requirePerm("convenios.gestionar"); const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound(); const d = await loadOrg(id, (await searchParams).mes); if (!d.org.id) notFound(); return <><Link href="/admin/convenios" className="mb-2 inline-block text-sm font-bold text-sport">← Convenios</Link><AdminHead title={d.org.name} /><OrgPanel {...d} /></>; }
