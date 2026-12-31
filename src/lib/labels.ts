export const STATUS: Record<string, { label: string; tone: Tone }> = {
  pendiente_pago: { label: "Pendiente de pago", tone: "orange" }, pendiente_validacion: { label: "Pendiente de validación", tone: "blue" },
  comprobante_solicitado: { label: "Nuevo comprobante solicitado", tone: "orange" }, confirmada: { label: "Confirmada", tone: "green" },
  rechazada: { label: "Rechazada", tone: "red" }, expirada: { label: "Expirada", tone: "gray" }, cancelada: { label: "Cancelada", tone: "gray" },
  en_revision: { label: "En revisión", tone: "blue" }, aprobado: { label: "Aprobado", tone: "green" }, rechazado: { label: "Rechazado", tone: "red" },
  activa: { label: "Activa", tone: "green" }, por_vencer: { label: "Por vencer", tone: "orange" }, vencida: { label: "Vencida", tone: "gray" }, por_iniciar: { label: "Por iniciar", tone: "blue" },
  solicitada: { label: "Solicitada", tone: "orange" }, agendada: { label: "Agendada", tone: "blue" }, aprobada: { label: "Aprobada", tone: "green" }, no_aprobada: { label: "No aprobada", tone: "red" },
  pendiente: { label: "Pendiente", tone: "orange" }, validado: { label: "Validado", tone: "green" }, enviada: { label: "Enviada", tone: "green" }, fallida: { label: "Fallida", tone: "red" }, enviando: { label: "Enviando", tone: "blue" },
};
export type Tone = "green" | "orange" | "red" | "gray" | "blue";
export const METHOD: Record<string, string> = { transferencia: "Transferencia", planilla: "Descuento por planilla", presencial: "Pago en el centro", debito: "Débito", credito: "Crédito", efectivo: "Efectivo", gift_card: "Gift card", cortesia: "Sin costo", pasarela: "Pago en línea" };
export const KIND: Record<string, string> = { pase: "Pase", mensual: "Mensual", paquete: "Paquete de clases", curso: "Curso", evento: "Evento" };
export const ROLE: Record<string, string> = { superadmin: "Superadministrador", admin: "Administrador", recepcion: "Recepción", profesor: "Profesor", cliente: "Cliente", encargado_convenio: "Encargado de convenio" };
export const SOURCE: Record<string, string> = { web: "Web", presencial: "Presencial", whatsapp: "WhatsApp", arriendo: "Arriendo" };
