/**
 * Puente de migraciones para un fork que arrastra migraciones propias (ROCA).
 *
 * Problema: el migrador de drizzle solo corre las migraciones cuya fecha (`when` del
 * journal) es MAYOR que la de la última aplicada en la base. Un fork cuya base ya tiene
 * migraciones propias con fecha reciente (ROCA: 2026-12-05) saltaría EN SILENCIO las
 * migraciones del original anteriores a esa fecha (0008–0032) y solo correría las nuevas
 * (0033+), dejando la base sin tablas que el código espera.
 *
 * Qué hace: busca las migraciones del journal con fecha <= la última aplicada que NO estén
 * registradas (por hash) y las aplica en orden, cada una en su transacción, anotándolas
 * como el migrador. Después, el arranque normal corre el resto.
 *
 * Corre solo al arrancar el contenedor (CMD del Dockerfile), siempre con --aplicar y antes de
 * migrate.mjs. A mano, con respaldo hecho, también sirve. En la imagen, desde la terminal del contenedor de Vocero
 * (Coolify → Terminal), DATABASE_URL ya está en el entorno:
 *   node puente-fork.mjs            # solo muestra qué haría
 *   node puente-fork.mjs --aplicar  # lo aplica
 * Es idempotente: una segunda corrida no encuentra nada pendiente.
 */
import postgres from "postgres";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// En la imagen corre SIEMPRE antes de migrate.mjs con --aplicar (ver CMD del Dockerfile).
const aplicar = process.argv.includes("--aplicar");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[puente] DATABASE_URL no está definida");
  process.exit(1);
}
const here = path.dirname(fileURLToPath(import.meta.url));
// En la imagen el script vive junto a ./drizzle; en el repo, en scripts/ (../drizzle).
const dir =
  process.env.MIGRATIONS_DIR ??
  (fs.existsSync(path.join(here, "drizzle")) ? path.join(here, "drizzle") : path.join(here, "..", "drizzle"));
const journal = JSON.parse(fs.readFileSync(path.join(dir, "meta", "_journal.json"), "utf8"));

const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { TimeZone: "UTC" } });
try {
  const [{ existe }] = await sql`select to_regclass('drizzle.__drizzle_migrations') is not null as existe`;
  if (!existe) {
    console.log("[puente] base nueva (sin historial): nada que poner al corriente.");
    process.exit(0);
  }
  const filas = await sql`select hash, created_at from drizzle.__drizzle_migrations`;
  const hashes = new Set(filas.map((r) => r.hash));
  const ultima = filas.reduce((m, r) => Math.max(m, Number(r.created_at)), 0);
  console.log(`[puente] migraciones registradas: ${filas.length}; última fecha: ${ultima}`);

  const pendientes = [];
  for (const e of journal.entries) {
    const texto = fs.readFileSync(path.join(dir, `${e.tag}.sql`), "utf8");
    const hash = crypto.createHash("sha256").update(texto).digest("hex");
    if (!hashes.has(hash) && e.when <= ultima) pendientes.push({ e, texto, hash });
  }
  if (pendientes.length === 0) {
    console.log("[puente] nada que poner al corriente.");
  }
  for (const { e, texto, hash } of pendientes) {
    console.log(`[puente] ${aplicar ? "aplico" : "aplicaría"} ${e.tag}`);
    if (!aplicar) continue;
    await sql.begin(async (tx) => {
      for (const parte of texto.split("--> statement-breakpoint")) {
        if (parte.trim()) await tx.unsafe(parte);
      }
      await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${hash}, ${e.when})`;
    });
  }
  if (pendientes.length && !aplicar) console.log("[puente] simulación: repite con --aplicar para ejecutarlo.");
} finally {
  await sql.end();
}
