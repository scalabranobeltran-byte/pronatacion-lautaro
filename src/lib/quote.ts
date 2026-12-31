import { quoteWithCode } from "@/app/actions/booking";
import { createClient } from "@/lib/supabase/client";
import type { Quote } from "@/lib/types";
type Err = { code?: string; message?: string } | null;
/** Total de la reserva. Con un cupón o una gift card pasa por el servidor, que cuenta los códigos equivocados. */
export async function getQuote(p: object & { coupon?: string | null; gift_card?: string | null }): Promise<{ data: Quote | null; error: Err }> {
  if (!p.coupon?.trim() && !p.gift_card?.trim()) return createClient().rpc("quote_booking", { p });
  const r = await quoteWithCode(p); return r.ok ? { data: r.data ?? null, error: null } : { data: null, error: { code: "PN001", message: r.error } };
}
