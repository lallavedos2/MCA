# Madera con Arte — Catálogo y cotizador

Catálogo de muebles a medida + gestión de cotizaciones, en español, con PWA instalable y notificaciones push para el admin.

## Stack
- Frontend: HTML/CSS/JavaScript, sin build step
- Base de datos/Auth/Storage: Supabase
- Hosting: Netlify (estático, sin build command)
- Notificaciones push: Web Push + Supabase Edge Function
- PWA instalable (manifest + service worker + botón "Instalar app")

## 1. Base de datos (Supabase)
En el SQL Editor de Supabase, en este orden:

1. `supabase/00_reset.sql` — limpia tablas/políticas previas (seguro de correr siempre, incluso si es la primera vez).
2. `supabase/01_schema.sql` — crea todo: catálogo, categorías, materiales, acabados, opciones de producto, solicitudes de cotización, adjuntos, ajustes del cotizador, estimados, perfiles de admin, suscripciones push, buckets de storage y políticas RLS.

Después, crea tu usuario admin en Supabase → Authentication → Users, y ejecútalo:

```sql
insert into public.profiles (id, role, full_name)
values ('TU_UUID_DE_AUTH', 'admin', 'Tu nombre')
on conflict (id) do update set role = 'admin', full_name = excluded.full_name;
```

## 2. Configurar el frontend
Edita `config.js`:

```js
SUPABASE_URL: "tu-url-de-supabase",
SUPABASE_ANON_KEY: "tu-anon-key",
VAPID_PUBLIC_KEY: "tu-clave-publica-vapid", // ver sección de notificaciones
BUSINESS_NAME: "Madera con Arte",
CURRENCY: "MXN",
LOCALE: "es-MX"
```

Importante: solo usa la clave ANON/pública de Supabase en este archivo. Nunca pongas la service-role key aquí.

## 3. Desplegar en Netlify
Sube esta carpeta completa (arrastrar y soltar en el panel de Deploys) o conéctala a un repositorio Git.

- Build command: ninguno
- Publish directory: `/` (la raíz del proyecto)

## 4. Notificaciones push (panel de admin)
Web Push necesita HTTPS, así que solo funciona una vez desplegado.

1. Genera un par de llaves VAPID (en tu máquina, con Node instalado):
   ```
   npx web-push generate-vapid-keys
   ```
2. Pon la llave pública en `config.js` → `VAPID_PUBLIC_KEY`.
3. Guarda la llave privada como secreto en Supabase (nunca en el frontend):
   ```
   supabase secrets set VAPID_PUBLIC_KEY=tu-llave-publica
   supabase secrets set VAPID_PRIVATE_KEY=tu-llave-privada
   supabase secrets set VAPID_SUBJECT=mailto:hola@maderaconarte.mx
   ```
4. Despliega la función que envía las notificaciones:
   ```
   supabase functions deploy send-quote-push --no-verify-jwt
   ```
5. En el dashboard de Supabase → Database → Webhooks → crea uno nuevo:
   - Tabla: `quote_requests`
   - Evento: `INSERT`
   - Tipo: Supabase Edge Functions → `send-quote-push`

Con esto, cada vez que llega una solicitud de cotización nueva, se envía una notificación push a todos los dispositivos de admin que hayan activado notificaciones (botón "Activar notificaciones" en el panel).

## 5. PWA (instalar como app)

El sitio se puede instalar como app (PWA). Hay **dos formas** de usarla:

### A) App del catálogo (para clientes y para ti)
1. Abre la página principal (`/`)
2. Toca **Instalar app**
3. La app se abre siempre en el catálogo público

Desde esta app puedes ir al admin tocando el enlace discreto **Admin** que está en el pie de página (footer).

### B) Acceso directo al panel de administración (recomendado para ti)
1. Abre en el navegador: `https://tu-dominio.com/admin.html`
2. Inicia sesión
3. Toca **Instalar app** (o en iPhone: Compartir → Añadir a pantalla de inicio)
4. Se crea un **segundo icono** en tu teléfono que abre directamente el panel de admin

Así tienes:
- Un icono → Catálogo (clientes)
- Otro icono → Admin (tú)

## 6. Panel de administración
Entra en `/admin.html` con el usuario admin que creaste.

Incluye: resumen, catálogo, solicitudes de cotización, cotizador (PDF/imagen), y versión móvil con barra inferior + menú lateral.

## Seguridad
El frontend nunca contiene una service-role key. Row Level Security en Supabase es el límite real de seguridad: los visitantes solo pueden leer el catálogo publicado y crear solicitudes de cotización; solo cuentas con `profiles.role = 'admin'` pueden gestionar datos privados del negocio.
