import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: "Pronatación – Pioneros Lautaro | Primer centro de natación de Lautaro", template: "%s | Pronatación Pioneros Lautaro" },
  description: "Piscina semiolímpica temperada y techada a 8 km de Lautaro. Nado libre, escuela formativa, hidrogimnasia, agua yoga y arriendo de carriles. Reserva en línea.",
  openGraph: { type: "website", locale: "es_CL", siteName: SITE.name, images: ["/img/piscina.jpg"] },
};
export const viewport: Viewport = { themeColor: "#062B49", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es-CL"><body>{children}</body></html>;
}
