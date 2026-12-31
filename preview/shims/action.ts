import { nav } from "../nav"; import { Redirect } from "./next";
/** Una acción de servidor que redirige navega y no devuelve resultado, igual que en Next. */
export const action = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { try { return await f(...a); } catch (e) { if (e instanceof Redirect) { nav.go(e.to); return new Promise<R>(() => {}); } throw e; } };
