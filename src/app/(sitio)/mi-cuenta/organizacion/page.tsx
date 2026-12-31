import { redirect } from "next/navigation";
import { OrgPanel } from "@/components/admin/org-panel";
import { requireUser } from "@/lib/auth";
import { loadOrg } from "@/lib/admin/org";
import { createClient } from "@/lib/supabase/server";
export default async function Page({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const me = await requireUser(); const sb = await createClient(); const { data } = await sb.from("v_org_members").select("organization_id").eq("user_id", me.id).eq("is_manager", true).eq("status", "validado").limit(1);
  if (!data?.length) redirect("/mi-cuenta"); return <OrgPanel {...await loadOrg(data[0].organization_id, (await searchParams).mes)} manager />;
}
