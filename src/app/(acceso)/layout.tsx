import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/site/chrome";
import { DemoBar } from "@/components/site/demo-bar";
import { demoRobots, isDemo } from "@/lib/data";
export const generateMetadata = demoRobots;
export default async function Layout({ children }: { children: React.ReactNode }) {
  return <><DemoBar on={await isDemo()} /><div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]"><div className="relative hidden bg-navy lg:block"><Image src="/img/carriles.jpg" alt="" fill sizes="50vw" className="object-cover opacity-70" /><div className="absolute inset-0 bg-linear-to-t from-navy via-navy/40 to-navy/30" /><p className="display absolute inset-x-12 bottom-14 text-5xl text-white">Aprende. Entrena. Disfruta del agua.</p></div>
    <main className="flex flex-col"><div className="bg-navy px-6 py-4 lg:rounded-bl-3xl"><Link href="/" aria-label="Volver al inicio"><Logo /></Link></div><div className="m-auto w-full max-w-md px-6 py-10">{children}</div></main></div></>;
}
