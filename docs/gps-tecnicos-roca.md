# Mapa de técnicos (fork ROCA)

Trabajo → Servicios trae una vista **Mapa** con la última ubicación de cada
técnico. Es un conector opcional: sin `TRACCAR_URL` la vista no aparece y el
resto de Servicios funciona igual.

```
Teléfono del técnico ──(app Traccar Client)──► Traccar en tu VPS ◄──(solo lectura)── Vocero
```

WhatsApp no sirve para esto: la API de WhatsApp Business no entrega la
«ubicación en tiempo real», solo un pin fijo (Nea ya lo usa al «llegué»).

## Antes de encenderlo: consentimiento

La ubicación de una persona es un dato personal. Antes de instalar la app en un
teléfono, el técnico firma el aviso de privacidad y su consentimiento (para qué
se usa la ubicación, en qué horario, quién la ve y cuánto se guarda). Vocero
ayuda a cumplirlo así:

- **Horario:** fuera de `GPS_HORARIO` y `GPS_DIAS` no se muestra la ubicación
  de nadie, aunque el teléfono siga mandando.
- **Nada se guarda en Vocero:** solo lee la última posición en cada consulta.
  El historial vive en Traccar; define ahí cuántos días se conserva.
- **Quién lo ve:** solo quien entra a Vocero.
- **Apagar al salir:** en la app Traccar Client, el técnico detiene el envío
  con un interruptor. Si el teléfono es personal, que lo apague al terminar.

## 1. Traccar en el VPS (Coolify)

1. Nuevo recurso → Docker Image `traccar/traccar:latest` (o el servicio
   «Traccar» del catálogo de Coolify si aparece).
2. Volúmenes persistentes: `/opt/traccar/data` y `/opt/traccar/logs`.
3. Dos dominios:
   - `traccar.TU-DOMINIO` → puerto **8082** (la página web de Traccar).
   - `gps.TU-DOMINIO` → puerto **5055** (por donde llegan las ubicaciones de
     la app, protocolo OsmAnd).
4. Entra a `https://traccar.TU-DOMINIO`, crea tu usuario administrador.

## 2. Un dispositivo por técnico

En Traccar → Dispositivos → «+»:

- **Nombre:** igual que el técnico en Vocero (Agendamiento → técnicos), por
  ejemplo `Alan`. Así Vocero sabe de quién es cada punto.
- **Identificador:** el que muestra la app Traccar Client en ese teléfono.

## 3. La app en cada teléfono

Traccar Client (Android / iOS, gratis):

- **Dirección del servidor:** `https://gps.TU-DOMINIO`
- **Identificador del dispositivo:** el mismo del paso 2.
- **Frecuencia:** 60 s está bien para ver el avance sin gastar mucha batería.
- Permiso de ubicación **«Permitir siempre»** (si no, deja de mandar con la
  pantalla apagada) y quitarle el ahorro de batería a la app en Android.

## 4. Usuario de solo lectura para Vocero

En Traccar → Usuarios → «+»: un usuario `vocero` con **Solo lectura** marcado,
con acceso a los dispositivos de los técnicos. Luego, en las variables de
Vocero:

| Variable | Ejemplo |
|---|---|
| `TRACCAR_URL` | `https://traccar.TU-DOMINIO` |
| `TRACCAR_USER` | el correo del usuario `vocero` |
| `TRACCAR_PASSWORD` | su contraseña |
| `GPS_HORARIO` | `07:00-21:00` (zona del negocio) |
| `GPS_DIAS` | `1-6` (1 = lunes … 7 = domingo) |

Redeploy de Vocero, y en Servicios aparece el botón **Mapa**. Se actualiza
cada 30 s. Una ubicación de más de 2 horas sale como «sin señal».
