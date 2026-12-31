import { Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
/** La vista previa no puede abrir otros sitios dentro de la página ni el menú de compartir: lo dice en vez de simularlo. */
export const LocationMap = ({ link }: { src: string; link: string | null }) => <div className="grid min-h-[356px] place-items-center rounded-3xl bg-navy p-8 text-center text-white lg:min-h-[456px]"><div className="max-w-sm"><p className="text-xl font-extrabold">Aquí va el mapa de Google</p><p className="mt-2 text-white/80">Esta vista previa no puede cargarlo. En el sitio real aparece con el marcador en el punto guardado. Los botones de ruta sí funcionan.</p>{link && <Button asChild variant="aqua" className="mt-5"><a href={link} target="_blank" rel="noopener">Ver el punto en Google Maps</a></Button>}</div></div>;
export function ShareButton({ text, className }: { text: string; url: string; className?: string }) {
  const [on, setOn] = useState(false);
  return <div className={className?.replace("px-3", "")}><Button type="button" variant="outline" size="lg" className="w-full" onClick={() => setOn(true)}><Share2 />Compartir ubicación</Button>{on && <p role="status" className="mt-2 whitespace-pre-line text-sm text-soft">{`En el sitio real se abre el menú de compartir del teléfono, o WhatsApp en el computador, con este texto:\n\n${text}`}</p>}</div>;
}
