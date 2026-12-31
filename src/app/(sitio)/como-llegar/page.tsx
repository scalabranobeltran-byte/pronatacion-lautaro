import type { Metadata } from "next";
import { LocationSection } from "@/components/site/location";
import { getLocation } from "@/lib/data";
export const metadata: Metadata = { title: "Cómo llegar", description: "Dirección, mapa, horarios y rutas para llegar a Pronatación Pioneros Lautaro, a 8 kilómetros de Lautaro." };
export default async function Page() { return <LocationSection page {...await getLocation()} />; }
