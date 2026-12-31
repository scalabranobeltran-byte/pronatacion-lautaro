/**
 * Contrato para medios de pago. Hoy opera la transferencia manual (validada por una persona).
 * Para sumar una pasarela (Webpay, Mercado Pago, Flow…): implementar PaymentProvider, crear la ruta de webhook que
 * verifique la firma del proveedor y, solo entonces, aprobar con provider/provider_ref en la tabla payments
 * (índice único: un mismo cobro externo no puede registrarse dos veces).
 */
export interface PaymentProvider {
  id: string;
  /** Inicia el cobro y devuelve a dónde enviar al cliente. */
  start(b: { token: string; code: string; total: number; email: string }): Promise<{ redirectUrl: string }>;
  /** Valida autenticidad del aviso del proveedor. Debe lanzar si la firma no es válida. */
  verifyWebhook(req: Request): Promise<{ providerRef: string; bookingToken: string; amount: number; paid: boolean }>;
}
export const manualTransfer: Pick<PaymentProvider, "id" | "start"> = { id: "manual", start: async (b) => ({ redirectUrl: `/reserva/${b.token}` }) };
