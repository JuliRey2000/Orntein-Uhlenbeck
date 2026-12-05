# Imagen de la interfaz web (React + TypeScript + Vite) del Laboratorio de Reversión a la Media,
# servida por nginx sin privilegios en el puerto 8080. nginx reenvía /api (y /docs) a la API.
#
# Contexto de construcción: la carpeta frontend/ (lo fija docker-compose.yml en la raíz):
#   docker compose up --build        → interfaz en http://localhost:8080
#
# Variables al arrancar el contenedor:
#   MRLAB_API_UPSTREAM   dirección de la API vista desde el contenedor (por defecto
#                        http://backend:8000, el servicio de docker-compose.yml; sin ruta)
#   MRLAB_MAX_UPLOAD_MB  el mismo límite de subida que la API (nginx admite 1 MB más)

# --- 1) Compilación: dependencias fijadas (package-lock.json) y paquete de producción -------
FROM node:22.23.5-bookworm-slim AS compilacion

ENV npm_config_audit=false \
    npm_config_fund=false \
    npm_config_update_notifier=false

WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# typecheck + vite build. Los tipos de la API ya están en src/api/schema.d.ts (no hace falta
# ../backend: `npm run check:types` se ejecuta fuera de Docker, en make openapi-check).
RUN npm run build

# --- 2) Servidor: nginx sin privilegios (usuario 101) ------------------------------------
FROM nginxinc/nginx-unprivileged:1.29.8-alpine

ENV MRLAB_API_UPSTREAM=http://backend:8000 \
    MRLAB_MAX_UPLOAD_MB=10 \
    NGINX_ENVSUBST_FILTER=^MRLAB_

# Plantilla (envsubst al arrancar), cabeceras comunes y cálculo de variables.
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/seguridad.conf /etc/nginx/snippets/seguridad.conf
COPY --chmod=755 nginx/05-mrlab.envsh /docker-entrypoint.d/05-mrlab.envsh
COPY --from=compilacion /app/dist /usr/share/nginx/html

USER 101

EXPOSE 8080

# Solo nginx: la API tiene su propio HEALTHCHECK y docker-compose.yml espera a que esté sana.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
