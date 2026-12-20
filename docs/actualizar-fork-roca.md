# Actualizar el fork de ROCA a la 2.14.1

Este fork se rehízo sobre `v2.14.1` del original y se le re-aplicaron las funciones propias de ROCA
(Agendamiento, Recordatorios, técnicos, citas de Nea, leads externos, plantillas adoptadas, promociones).
Se descartaron dos commits porque el original ya los trae: el logo del lateral y el arreglo de seguridad 2.5.3.

## Lo delicado: las migraciones

El migrador de drizzle solo corre las migraciones con fecha **mayor** a la última aplicada. La base de
producción tenía migraciones propias del fork (0008–0010, de 2026-12-05); el migrador habría **saltado en
silencio** las 0008–0032 del original. Se resolvió así:

- Las tres migraciones viejas del fork se retiraron y sus tablas (`reminder_log`, `technician`) pasan a la
  `0035_fork_roca_agendamiento`, escrita con `IF NOT EXISTS` para no chocar con las tablas que ya existen.
- `scripts/puente-fork.mjs` corre solo al arrancar el contenedor, antes de `migrate.mjs`, y aplica las
  migraciones del original que la base no tiene registradas. No hace nada si no hay pendientes ni en una base nueva.

Probado en una copia de la base con las migraciones viejas: 11 → 39 migraciones, tablas del fork intactas, y una segunda
corrida no cambia nada.

## Antes de desplegar

1. **Respaldo de la base** (Coolify → Postgres → Backups → Backup Now).
2. Confirma que Vocero tiene un volumen persistente en `/data` (Storages): desde 1.4 los adjuntos, el logo y el icono
   se guardan ahí.
3. Quita `SOURCE_COMMIT` si lo escribiste a mano en las variables de Coolify.
4. Lee `docs/migrar-a-2.0.md`: desde 2.0 Vocero ya no trae agente propio, contesta el que conectas (Nea) por
   `/api/bot/*` con `BOT_API_KEY`. Nea debe ir en la versión compatible (ver su repositorio).

## Después

- La barra lateral debe decir `v2.14.1`.
- Revisa Ajustes → IA: tu `OPENROUTER_*` sigue valiendo, pero la llave de Ajustes manda.
- Para conservar los nombres de contacto que renombraste a mano (cambio de 1.4), corre una vez en Postgres:
  `UPDATE "contact" SET "name_source" = 'manual';`
