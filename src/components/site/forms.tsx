"use client";
import { SmartForm } from "./form";
import { requestReset, setPassword, signIn, signUp } from "@/app/actions/auth";
import { sendMessage, submitRental } from "@/app/actions/booking";
import { loginSchema, messageSchema, newPasswordSchema, registerSchema, rentalSchema, resetSchema } from "@/lib/schemas";
import { addDays, todayCL } from "@/lib/utils";
import type { Row } from "@/lib/types";
const mail = { name: "email", label: "Correo electrónico", type: "email", autoComplete: "email" }, tel = { name: "phone", label: "Teléfono", type: "tel", autoComplete: "tel", placeholder: "+56 9 1234 5678" };
export const LoginForm = ({ back }: { back?: string }) => <SmartForm schema={loginSchema} submit="Ingresar" action={(d) => signIn(d, back)} fields={[mail, { name: "password", label: "Contraseña", type: "password", autoComplete: "current-password" }]} />;
export const RegisterForm = () => <SmartForm schema={registerSchema} submit="Crear cuenta" action={signUp} fields={[{ name: "full_name", label: "Nombre completo", autoComplete: "name" }, mail, tel, { name: "password", label: "Contraseña", type: "password", autoComplete: "new-password", hint: "Mínimo 10 caracteres." }]} />;
export const ResetForm = () => <SmartForm schema={resetSchema} submit="Enviar enlace" action={requestReset} fields={[mail]} />;
export const NewPasswordForm = () => <SmartForm schema={newPasswordSchema} submit="Guardar contraseña" action={setPassword} fields={[{ name: "password", label: "Nueva contraseña", type: "password", autoComplete: "new-password", hint: "Mínimo 10 caracteres." }]} />;
export const ContactForm = () => <SmartForm schema={messageSchema} submit="Enviar mensaje" action={sendMessage} fields={[{ name: "name", label: "Nombre", autoComplete: "name" }, { ...mail, half: true }, { ...tel, half: true }, { name: "subject", label: "Motivo", options: [["Consulta general", "Consulta general"], ["Escuela formativa", "Escuela formativa"], ["Convenio para empresa", "Convenio para empresa"], ["Gift card", "Gift card"], ["Otro", "Otro"]] }, { name: "message", label: "Mensaje", type: "textarea" }]} />;
export const RentalForm = ({ me, times }: { me?: Row | null; times: string[] }) => <SmartForm schema={rentalSchema} submit="Enviar solicitud" action={submitRental} defaults={{ name: me?.full_name ?? "", email: me?.email ?? "", phone: me?.phone ?? "", start_date: addDays(todayCL(), 7), lanes: "1", people: "" }} fields={[
  { name: "organization", label: "Club, equipo o institución", half: true }, { name: "group_type", label: "Tipo de grupo", half: true, options: ["Club", "Equipo", "Entrenador", "Institución", "Deportista", "Grupo de amigos"].map((x) => [x, x]) },
  { name: "lanes", label: "Cantidad de carriles", half: true, options: ["1", "2", "3", "4", "5", "6"].map((x) => [x, x]) }, { name: "people", label: "Cantidad total de personas", type: "number", min: 1, half: true, hint: "Máximo 8 personas por carril." },
  { name: "weekdays", label: "Días de entrenamiento (define tu frecuencia semanal)", days: true }, { name: "time", label: "Horario de inicio", half: true, options: times.map((t) => [t, t]), hint: "Sesiones de 1 hora." }, { name: "start_date", label: "Fecha de inicio", type: "date", min: todayCL(), half: true },
  { name: "name", label: "Persona de contacto", autoComplete: "name" }, { ...mail, half: true }, { ...tel, half: true }, { name: "message", label: "Comentarios (opcional)", type: "textarea" }]} />;
