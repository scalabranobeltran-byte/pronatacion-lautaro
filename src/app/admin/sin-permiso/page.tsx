import { ShieldAlert } from "lucide-react";
import { Empty } from "@/components/ui";
export default function Page() { return <Empty icon={<ShieldAlert />} title="No tienes acceso a esta sección">Pide a un administrador que habilite el permiso para tu rol.</Empty>; }
