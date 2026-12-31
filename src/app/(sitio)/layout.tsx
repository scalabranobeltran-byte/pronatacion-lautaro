import { BottomNav, Footer, Header, WhatsAppFab } from "@/components/site/chrome";
import { getMe, isStaff } from "@/lib/auth";
import { getContact, getSeasonInfo } from "@/lib/data";
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [me, contact, season] = await Promise.all([getMe(), getContact(), getSeasonInfo()]);
  return <><a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-white focus:p-3">Saltar al contenido</a>
    <Header user={!!me} staff={isStaff(me)} contact={contact} season={season?.name ?? null} /><main id="contenido" className="min-h-[60dvh]">{children}</main><Footer contact={contact} season={season?.name ?? null} /><BottomNav user={!!me} /><WhatsAppFab contact={contact} /></>;
}
