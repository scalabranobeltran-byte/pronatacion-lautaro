/** Aviso de modelo. Se enciende y apaga en Configuración → Banco y reglas. */
export const DemoBar = ({ on }: { on: boolean }) => on ? <p role="note" className="bg-amber-300 px-4 py-2 text-center text-sm font-bold text-navy">Modelo de demostración: las reservas y los pagos no son reales.</p> : null;
