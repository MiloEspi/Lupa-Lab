# Subir a producción

Mismo esquema que Lupa Dental, con base y despliegue propios: **backend y Postgres en Railway, front en
Vercel, archivos en Cloudflare R2 y mail por API (Resend)**. Vercel reenvía `/api` a Railway: para el
navegador todo es un solo dominio y la cookie de sesión anda sin CORS.

## 1. Railway

1. Proyecto nuevo con un servicio **Postgres** y otro desde este repo, con *Root Directory* `backend` y
   *Config file* `/backend/railway.json`. Migra, junta los estáticos y levanta solo.
2. Generar el dominio público del servicio.
3. Variables del backend:

| Variable | Valor |
|---|---|
| `SECRET_KEY` | Una clave larga y nueva |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `FRONTEND_URL` | `https://el-dominio` (sale en los links de los mails) |
| `CSRF_TRUSTED_ORIGINS` | `https://el-dominio,https://el-backend.up.railway.app` (el segundo, para el admin) |
| `ARCHIVOS_BACKEND` | `r2` (sin esto los archivos se pierden en cada despliegue) |
| `R2_ENDPOINT`, `R2_BALDE`, `R2_CLAVE`, `R2_SECRETO` | Los de Cloudflare |
| `EMAIL_BACKEND` | `anymail.backends.resend.EmailBackend` |
| `RESEND_API_KEY` | La de Resend |
| `DEFAULT_FROM_EMAIL` | Un mail del dominio verificado |

**No** cargar `DEBUG`, `SIN_LOGIN` ni `SEMILLA_PASSWORD`.

Corre un solo proceso con 8 hilos a propósito: los límites de intentos viven en su memoria. Para sumar
procesos o réplicas hace falta antes una caché compartida (`CACHES`).

## 2. Cloudflare R2

Un balde privado y una clave con permiso solo sobre él. El navegador sube y baja directo, así que
necesita esta regla CORS:

```json
[{ "AllowedOrigins": ["https://el-dominio"], "AllowedMethods": ["GET", "PUT"],
   "AllowedHeaders": ["content-type", "x-amz-checksum-sha256"], "MaxAgeSeconds": 3600 }]
```

## 3. Vercel

1. En `frontend/vercel.json`, cambiar `CAMBIAR-POR-EL-BACKEND` por el dominio de Railway.
2. Proyecto desde este repo, con *Root Directory* `frontend`, y el dominio propio.

## 4. Primer ingreso

Con `railway ssh` en el backend, `python manage.py createsuperuser`. Después, en
`https://el-backend.up.railway.app/admin/`, crear el laboratorio y sumarse como miembro. No correr
`semilla_demo` ni `cargar_demo`.

## 5. Antes de usarlo en serio

- Backups de Postgres prendidos, y **probar restaurar uno**.
- Un caso completo: ingresar, invitar a alguien (que llegue el mail), subir un escaneo y despachar.
