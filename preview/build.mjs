// Genera preview/dist (ver preview/LEEME.md). No forma parte del despliegue de producción.
import { PGlite } from "@electric-sql/pglite";
import tailwind from "@tailwindcss/postcss";
import esbuild from "esbuild";
import postcss from "postcss";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
const root = path.resolve(import.meta.dirname, ".."), P = (...x) => path.join(root, ...x), out = P("preview/dist"); rmSync(out, { recursive: true, force: true }); mkdirSync(path.join(out, "img"), { recursive: true });
// 1. Base ya migrada, para que abra más rápido
const db = await PGlite.create(); await db.exec(readFileSync(P("preview/prelude.sql"), "utf8")); for (const f of readdirSync(P("supabase/migrations")).sort()) await db.exec(readFileSync(P("supabase/migrations", f), "utf8")); const dir = Buffer.from(await (await db.dumpDataDir("gzip")).arrayBuffer()); await db.close();
const pg = P("node_modules/@electric-sql/pglite/dist"); const parts = { wasm: gzipSync(readFileSync(path.join(pg, "pglite.wasm")), { level: 9 }), fs: gzipSync(readFileSync(path.join(pg, "pglite.data")), { level: 9 }), dir }; for (const [k, b] of Object.entries(parts)) writeFileSync(path.join(out, `pg-${k}.js`), `(window.PN??={}).${k}="${b.toString("base64")}";`);
// 2. Rutas de src/app
const routes = []; (function walk(d, seg, layouts) { const l = existsSync(path.join(d, "layout.tsx")) && d !== P("src/app") ? [path.join(d, "layout.tsx"), ...layouts] : layouts; if (existsSync(path.join(d, "page.tsx"))) routes.push({ seg, page: path.join(d, "page.tsx"), l }); for (const e of readdirSync(d)) if (statSync(path.join(d, e)).isDirectory() && !["actions", "api", "auth"].includes(e)) walk(path.join(d, e), /^\(/.test(e) ? seg : [...seg, e], l); })(P("src/app"), [], []);
routes.sort((a, b) => a.seg.filter((s) => s[0] === "[").length - b.seg.filter((s) => s[0] === "[").length);
const src = `${routes.map((r, i) => `import P${i} from ${JSON.stringify(r.page)};${r.l.map((x, j) => `import L${i}_${j} from ${JSON.stringify(x)};`).join("")}`).join("\n")}\nexport { default as NotFoundPage } from ${JSON.stringify(P("src/app/not-found.tsx"))};\nexport default [${routes.map((r, i) => `{re:/^\\/${r.seg.map((s) => s[0] === "[" ? "([^/]+)" : s).join("\\/")}\\/?$/,keys:${JSON.stringify(r.seg.filter((s) => s[0] === "[").map((s) => s.slice(1, -1)))},page:P${i},layouts:[${r.l.map((_, j) => `L${i}_${j}`).join(",")}]}`).join(",")}];`;
const S = (f) => P("preview/shims", f), shim = { "next/link": S("next.tsx"), "next/image": S("image.tsx"), "next/navigation": S("next.tsx"), "next/cache": S("next.tsx"), "next/headers": S("next.tsx"), "next/server": S("next.tsx"), "node:crypto": S("crypto.ts"), "write-excel-file/browser": S("excel.ts"), "server-only": P("tests/empty.ts") };
const resolve = (p) => [p, p + ".ts", p + ".tsx", p + "/index.tsx"].find((f) => existsSync(f) && statSync(f).isFile());
const plugin = { name: "vista-previa", setup(b) {
  b.onResolve({ filter: /^virtual:routes$/ }, () => ({ path: "routes", namespace: "v" })); b.onLoad({ filter: /.*/, namespace: "v" }, () => ({ contents: src, loader: "tsx", resolveDir: root }));
  b.onResolve({ filter: /^(next\/|node:crypto|write-excel-file|server-only)/ }, (a) => shim[a.path] && { path: shim[a.path] });
  b.onResolve({ filter: /lib\/supabase\/(server|client|admin)$|^\.\/supabase\/(server|client|admin)$/ }, () => ({ path: S("supabase.ts") }));
  b.onResolve({ filter: /\/(location-map|share-button)$/ }, () => ({ path: S("ubicacion.tsx") }));
  b.onResolve({ filter: /^@\/app\/actions\// }, (a) => ({ path: resolve(P("src", a.path.slice(2))), namespace: "accion" }));
  b.onLoad({ filter: /.*/, namespace: "accion" }, (a) => ({ resolveDir: root, loader: "ts", contents: `import * as m from ${JSON.stringify(a.path)}; import { action } from ${JSON.stringify(S("action.ts"))};\n${[...readFileSync(a.path, "utf8").matchAll(/export (?:async function|const) (\w+)/g)].map(([, n]) => `export const ${n} = action(m.${n});`).join("\n")}` }));
  b.onResolve({ filter: /^@\// }, (a) => ({ path: resolve(P("src", a.path.slice(2))) }));
  b.onResolve({ filter: /^(fs|path|url|module|crypto|util|fs\/promises|node:.*)$/ }, () => ({ path: P("preview/shims/vacio.ts") }));
} };
const r = await esbuild.build({ entryPoints: [P("preview/main.tsx")], outfile: path.join(out, "app.js"), bundle: true, format: "esm", platform: "browser", target: "es2022", jsx: "automatic", minify: true, loader: { ".sql": "text" }, inject: [S("globals.ts")], plugins: [plugin], tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } }, define: { "process.env.VERCEL": "undefined", "process.env.SUPABASE_SECRET_KEY": '"vista-previa"', "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_SITE_URL": '"https://vista-previa.invalid"', "process.env.RESEND_API_KEY": '""', "process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY": '""', "process.env.EMAIL_FROM": '""', "process.env.CRON_SECRET": '""' }, metafile: true, logLevel: "warning" });
// 3. Estilos con la tipografía incluida
let css = (await postcss([tailwind({ optimize: true })]).process(readFileSync(P("src/app/globals.css"), "utf8") + '\n@source "../../preview";', { from: P("src/app/globals.css") })).css;
css = css.replace(/@font-face\s*{[^}]*}/g, (f) => /latin-wght|latin-ext/.test(f) ? f : "").replace(/url\((['"]?)([^'")]+\.woff2)\1\)/g, (_, _q, u) => `url(data:font/woff2;base64,${readFileSync(P("node_modules/@fontsource-variable/manrope", u.replace(/^.*?(files\/)/, "$1"))).toString("base64")})`);
writeFileSync(path.join(out, "app.css"), css); cpSync(P("public/img"), path.join(out, "img"), { recursive: true }); cpSync(P("public/videos"), path.join(out, "videos"), { recursive: true }); cpSync(P("preview/comprobante-demo.jpg"), path.join(out, "img/comprobante-demo.jpg")); cpSync(P("preview/index.html"), path.join(out, "index.html"));
for (const f of readdirSync(out)) if (statSync(path.join(out, f)).isFile()) console.log(f, (statSync(path.join(out, f)).size / 1024).toFixed(0) + " KB"); void r;
