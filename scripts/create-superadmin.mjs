// Uso: ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create  (con NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY definidos)
import { createClient } from "@supabase/supabase-js";
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name = "Superadministrador" } = process.env;
if (!url || !key || !email) { console.error("Define NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY y ADMIN_EMAIL."); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
if (password) {
  const { error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error && !/already/i.test(error.message)) throw error;
}
const { data, error } = await sb.from("profiles").update({ role: "superadmin" }).eq("email", email.toLowerCase()).select("id");
if (error) throw error;
console.log(data.length ? `${email} ahora es superadministrador.` : "No existe una cuenta con ese correo: regístrala o define ADMIN_PASSWORD.");
