"use client";
import { cva, type VariantProps } from "class-variance-authority";
import { Dialog as D, Slot } from "radix-ui";
import { ChevronDown, Loader2, X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";
import { STATUS, type Tone } from "@/lib/labels";

export const buttonVariants = cva("inline-flex items-center justify-center gap-2 rounded-xl font-bold whitespace-nowrap transition-[background,transform,box-shadow] duration-150 active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-[1.15em] [&_svg]:shrink-0", {
  variants: {
    variant: {
      primary: "bg-sport text-white hover:bg-sport-dark shadow-[0_8px_20px_-8px_rgb(0_119_182/.7)]", navy: "bg-navy text-white hover:bg-navy-2",
      aqua: "bg-aqua text-navy hover:bg-[#2cc6e6] shadow-[0_10px_26px_-8px_rgb(0_180_216/.8)]", outline: "border bg-white text-navy hover:bg-mist hover:border-sport/40",
      ghost: "text-navy hover:bg-mist", glass: "bg-white/10 text-white border border-white/35 backdrop-blur hover:bg-white/20", danger: "bg-bad text-white hover:bg-[#a01620]", dangerGhost: "text-bad hover:bg-bad-bg",
    },
    size: { sm: "h-10 px-3.5 text-sm", md: "h-12 px-5 text-[15px]", lg: "h-14 px-7 text-base", icon: "size-11" },
  }, defaultVariants: { variant: "primary", size: "md" },
});
export function Button({ className, variant, size, asChild, loading, children, ...p }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean }) {
  const cls = cn(buttonVariants({ variant, size }), className);
  if (asChild) return <Slot.Root className={cls} {...p}>{children}</Slot.Root>;
  return <button className={cls} disabled={loading || p.disabled} {...p}>{loading && <Loader2 className="animate-spin" />}{children}</button>;
}

const field = "w-full rounded-xl border border-[#C6D2DD] bg-white px-3.5 text-base text-ink placeholder:text-[#8698A8] transition focus:border-sport focus:outline-none focus:ring-4 focus:ring-sport/15 aria-[invalid=true]:border-bad disabled:bg-mist";
export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(field, "h-12", className)} {...p} />;
export const Textarea = ({ className, ...p }: React.ComponentProps<"textarea">) => <textarea className={cn(field, "min-h-24 py-3", className)} {...p} />;
export const Select = ({ className, children, ...p }: React.ComponentProps<"select">) => (
  <span className="relative block"><select className={cn(field, "h-12 appearance-none pr-10", className)} {...p}>{children}</select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-soft" aria-hidden /></span>
);
export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: React.ReactElement; className?: string }) {
  const id = React.useId();
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-sm font-bold text-navy">{label}</label>
      {React.cloneElement(children as React.ReactElement<Record<string, unknown>>, { id, "aria-invalid": !!error || undefined, "aria-describedby": error || hint ? id + "d" : undefined })}
      {(error || hint) && <p id={id + "d"} className={cn("text-[13px]", error ? "font-semibold text-bad" : "text-soft")}>{error ?? hint}</p>}
    </div>
  );
}
export const Card = ({ className, ...p }: React.ComponentProps<"div">) => <div className={cn("rounded-2xl border bg-white shadow-card", className)} {...p} />;
const tones: Record<Tone, string> = { green: "bg-ok-bg text-ok", orange: "bg-warn-bg text-warn", red: "bg-bad-bg text-bad", gray: "bg-off-bg text-off", blue: "bg-[#E1F1FA] text-sport-dark" };
export const Badge = ({ tone = "blue", className, ...p }: React.ComponentProps<"span"> & { tone?: Tone }) => <span className={cn("inline-flex h-fit shrink-0 items-center gap-1.5 self-center rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap", tones[tone], className)} {...p} />;
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS[status]?.tone ?? "gray"}>{STATUS[status]?.label ?? status}</Badge>;
export function Alert({ tone = "blue", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <div role={tone === "red" ? "alert" : "status"} className={cn("rounded-xl px-4 py-3 text-sm font-medium leading-relaxed", tones[tone], className)}>{children}</div>;
}
export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}><D.Portal>
      <D.Overlay className="fixed inset-0 z-[70] bg-navy/55 backdrop-blur-[2px]" />
      <D.Content aria-describedby={undefined} className={cn("rise fixed inset-x-0 bottom-0 z-[71] max-h-[92dvh] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-lift sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(94vw,34rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:p-7 sm:[animation:none]", wide && "sm:w-[min(94vw,56rem)]")}>
        <div className="mb-5 flex items-start justify-between gap-4"><div><D.Title className="text-xl font-extrabold">{title}</D.Title>{description && <p className="mt-1 text-sm text-soft">{description}</p>}</div>
          <D.Close className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-xl hover:bg-mist" aria-label="Cerrar"><X className="size-5" /></D.Close></div>
        {children}
      </D.Content>
    </D.Portal></D.Root>
  );
}
export const Empty = ({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) => (
  <div className="grid place-items-center rounded-2xl border border-dashed bg-mist/60 px-6 py-12 text-center"><span className="mb-3 text-sport [&_svg]:size-8 [&_svg]:stroke-[1.6]">{icon}</span><p className="font-bold text-navy">{title}</p>{children && <div className="mt-1.5 max-w-md text-sm text-soft">{children}</div>}</div>
);
