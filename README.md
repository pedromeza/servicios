# PGPM MEX · Admin de cuentas, suscripciones y licencias

Aplicación privada para llevar el control de:

- **Clientes** a quienes vendes.
- **Cuentas** (Autodesk, Microsoft, Adobe…): usuario y contraseña cifrados, tipo administrador/usuario y de qué cuenta admin depende cada usuario.
- **Suscripciones** vendidas: cuenta, cliente, programas incluidos (solo AutoCAD, colección completa…), fecha de compra, costo, precio, fecha de renovación y estado.
- **Licencias** (claves de Windows, Office, antivirus, Adobe…): clave cifrada, disponible/utilizada, cliente, fecha de uso, precio y costo.
- **Ventas**: todo lo cobrado en un solo libro (suscripciones, renovaciones, licencias con precio y otras ventas como servicios o hardware), totales por mes y exportación a Excel.
- **Panel** con renovaciones próximas, ganancia acumulada y existencias de licencias.
- **Aviso diario por correo** con las renovaciones a 30, 15, 7, 3, 1 y 0 días (y las vencidas).

Stack: Next.js 16 · Supabase (Postgres + Auth) · Resend · Vercel. Todo cabe en los planes gratuitos.

## Seguridad

| Protección | Cómo funciona |
| --- | --- |
| Cifrado en reposo | Correos de cuentas, contraseñas, claves de licencia, contactos y notas se cifran con **AES-256-GCM** antes de guardarse. La llave (`ENCRYPTION_KEY`) solo existe en el servidor. Si roban la base de datos, ven basura. |
| Secretos bajo demanda | Contraseñas y claves **no** se mandan al navegador en las listas. Se descifran una por una al pulsar *mostrar* o *copiar* y cada consulta queda en la bitácora (sección Seguridad). |
| RLS | Políticas de seguridad por fila en Postgres: cada usuario solo puede leer/escribir sus propias filas. |
| Registro cerrado | No hay página de registro. Creas tu usuario a mano en Supabase y, además, `ALLOWED_EMAILS` limita quién puede entrar. |
| Cabeceras | `X-Frame-Options`, `nosniff`, `Referrer-Policy` y `noindex`. |

> **Importante:** guarda `ENCRYPTION_KEY` en un gestor de contraseñas. Si la pierdes, los datos cifrados no se pueden recuperar.

## Puesta en marcha (≈ 20 minutos)

### 1. Supabase (base de datos y login)

1. Crea un proyecto gratuito en <https://supabase.com>.
2. Abre **SQL Editor → New query**, pega el contenido de [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) y ejecútalo. Las migraciones posteriores (`0002…` a `0006…`) se aplican solas en cada despliegue si configuras `DATABASE_URL` (ver *Migraciones automáticas* más abajo); si no, ejecútalas a mano en orden.
3. **Authentication → Sign In / Providers → Email**: desactiva *Allow new users to sign up*. (Opcional: desactiva *Confirm email* para no depender del correo de confirmación.)
4. **Authentication → Users → Add user → Create new user**: tu correo y una contraseña larga. Marca *Auto Confirm User*.
5. **Project Settings → API**: copia `Project URL`, la llave `anon`/`publishable` y la llave `service_role` (esta última es secreta).

### 1b. Migraciones automáticas (recomendado)

Para no tener que pegar SQL cada vez que el esquema cambia:

1. En Supabase, **Project Settings → Database**, ten a mano la contraseña de la base de datos (si no la recuerdas, **Reset database password**).
2. En Vercel (**Settings → Environment Variables**) agrega `SUPABASE_DB_PASSWORD` con esa contraseña y `SUPABASE_DB_REGION` con la región del proyecto (aparece en la tarjeta del proyecto en Supabase, p. ej. `us-east-2`). La app arma la conexión al Session pooler por ti. Alternativa: `DATABASE_URL` con la URI completa de **Connect → Session pooler**.

Desde entonces, cada `npm run build` (y por tanto cada despliegue en Vercel) ejecuta `scripts/migrate.mjs`, que:

- crea la tabla `schema_migrations` la primera vez y registra las migraciones que ya aplicaste a mano, sin volver a correrlas;
- aplica, en orden y cada una dentro de una transacción, solo los archivos nuevos de `supabase/migrations/`;
- si una falla, la revierte y el despliegue se detiene con el error en el log, para que la versión anterior siga en línea;
- si no logra conectar (URI o contraseña incorrectas), solo avisa en el log y el despliegue continúa; dentro de la app verás un aviso amarillo con las migraciones pendientes.

También puedes lanzarlo a mano con `npm run migrate`. Sin `DATABASE_URL` el script solo avisa y no hace nada.

### 2. Llave de cifrado

```bash
openssl rand -base64 32
```

Guarda el resultado: será `ENCRYPTION_KEY`.

### 3. Correo: Gmail o Resend

**Opción A, Gmail (recomendada sin dominio propio).** Los correos salen desde tu cuenta y llegan a la bandeja principal.

1. En tu cuenta de Google activa la **verificación en dos pasos**.
2. Entra a <https://myaccount.google.com/apppasswords>, crea una contraseña de aplicación llamada "PGPM Admin" y copia las 16 letras.
3. Define `GMAIL_USER` (tu correo) y `GMAIL_APP_PASSWORD` (las 16 letras). Gmail permite unos 500 envíos al día.

**Opción B, Resend.**

1. Crea una cuenta gratuita en <https://resend.com> y genera una **API key**.
2. Sin dominio propio puedes enviar desde `onboarding@resend.dev` **solo a tu propio correo** (el de la cuenta de Resend). Con dominio verificado puedes usar `avisos@tudominio.com`.

### 4. Variables de entorno

Copia `.env.example` a `.env.local` y rellena los valores. Las mismas variables se configuran en Vercel.

```bash
cp .env.example .env.local
```

### 5. Probar en tu computadora

```bash
npm install
```

```bash
npm run dev
```

Abre <http://localhost:3000> e inicia sesión con el usuario que creaste en Supabase.

### 6. Publicar en Vercel (dominio gratuito)

1. Sube el proyecto a un repositorio de GitHub (privado).
2. En <https://vercel.com> → **Add New → Project** → importa el repositorio.
3. En **Environment Variables** pega todas las variables de `.env.local`. Agrega también `CRON_SECRET` con una cadena larga aleatoria.
4. Deploy. Tu app quedará en `https://<nombre>.vercel.app`.
5. El archivo [`vercel.json`](vercel.json) programa el cron diario (14:00 UTC = 08:00 CDMX) que llama a `/api/cron/renewals`. Vercel manda automáticamente `Authorization: Bearer <CRON_SECRET>`.
6. En Supabase → **Authentication → URL Configuration** pon tu URL de Vercel como *Site URL*.

Para probar el cron a mano:

```bash
curl -H "Authorization: Bearer TU_CRON_SECRET" https://<nombre>.vercel.app/api/cron/renewals
```

> El plan gratuito de Supabase pausa proyectos tras 7 días sin actividad. El cron diario lo mantiene despierto; si se llegara a pausar, se reactiva con un clic en el panel de Supabase.

## Mercado Pago: links de pago (opcional)

1. En [developers.mercadopago.com](https://www.mercadopago.com.mx/developers) entra a **Tus integraciones → Crear aplicación**, elige **Checkout Pro** y tipo **API de Preferences**.
2. En la aplicación abre **Credenciales de producción** y copia el **Access Token**. Guárdalo en Vercel como `MP_ACCESS_TOKEN` y vuelve a desplegar.
3. En la aplicación abre **Webhooks → Configurar notificaciones**, modo productivo, URL `https://<tu-app>.vercel.app/api/mercadopago/webhook`, evento **Pagos**. Copia la **clave secreta** y guárdala como `MP_WEBHOOK_SECRET` (opcional pero recomendado).
4. Listo: aparece **Link de pago** en Renovaciones y en la ficha del cliente, y **Cobrar con link** en Ventas. Los links solo se generan **a mano**: mandar recordatorios (manuales o automáticos) no crea links. Si la suscripción ya tiene un link pendiente generado a mano, el correo de recordatorio lleva a ese link; si no, al enlace de pago de Ajustes.

Cuando el cliente paga, Mercado Pago avisa a la app: si el link era de una suscripción se registra la renovación con su nueva fecha, y si era un cobro suelto se registra como otra venta. La app siempre consulta el pago a Mercado Pago antes de registrar nada.

Si después hay un **reembolso total o un contracargo**, la app deshace lo registrado: quita el cobro de renovación y regresa la suscripción a su vencimiento y programas anteriores (salvo que la hayas cambiado después del pago), o manda la venta a la papelera. El link queda como "Reembolsado" y te llega un correo a `NOTIFY_EMAIL` para que retires el acceso al cliente. Los reembolsos parciales no se procesan.

## Estructura

```
src/
  app/
    login/                 inicio de sesión
    (app)/                 zona privada: panel, clientes, cuentas, suscripciones, licencias, ventas, seguridad
    api/cron/renewals/     aviso diario por correo
    api/ventas/export/     libro de ventas en .xlsx
  components/              UI (botones, diálogos, campo secreto…) y gestores por módulo
  lib/
    actions.ts             acciones de servidor: validan (zod), cifran y guardan
    data.ts                lecturas: consultan Supabase y descifran
    crypto.ts              AES-256-GCM
    auth.ts                requireUser(): sesión + lista de correos permitidos
    supabase/server.ts     clientes de Supabase (sesión y servicio)
  proxy.ts                 refresca la sesión y protege rutas
supabase/migrations/       esquema SQL con políticas RLS (se aplican solas en cada despliegue, ver 1b)
scripts/migrate.mjs        aplica las migraciones pendientes antes de `next build`
```

## Comandos

```bash
npm run dev      # desarrollo
npm run build    # compilar
npm run lint     # revisar código
```
