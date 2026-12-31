import QRCode from "qrcode";
/** QR con un identificador aleatorio de 256 bits. No contiene nombre, correo ni datos de la reserva. */
export function QR({ token, className }: { token: string; className?: string }) {
  const q = QRCode.create(token, { errorCorrectionLevel: "M" }), n = q.modules.size; let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.modules.get(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return <svg viewBox={`0 0 ${n + 4} ${n + 4}`} role="img" aria-label="Código QR de ingreso" className={className} shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d={d} fill="#062B49" /></svg>;
}
