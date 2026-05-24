#!/usr/bin/env bash
# =============================================================================
# deploy.sh — TCG Tournament: Cloud Run (backend) + Firebase Hosting (frontend)
# =============================================================================
# Requisitos previos:
#   - gcloud CLI instalado y autenticado:  gcloud auth login
#   - Docker instalado y corriendo
#   - firebase-tools instalado:            npm install -g firebase-tools
#   - firebase-tools autenticado:          firebase login
#   - Archivo firebase.json actualizado (el de este deployment/)
#   - svelte.config.js actualizado (el de este deployment/)
#   - Patch de main.go aplicado (ver main.go.patch.go)
#   - npm install --save-dev @sveltejs/adapter-static  (en frontend/)
# =============================================================================

set -euo pipefail

# ── Configuración ──────────────────────────────────────────────────────────────
PROJECT_ID="tcg-tournament-51eba"
REGION="southamerica-east1"          # Mismo que Firestore
SERVICE_NAME="tcg-backend"
IMAGE="gcr.io/${PROJECT_ID}/${SERVICE_NAME}"

# ── Colores para output ────────────────────────────────────────────────────────
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
step() { echo -e "\n${CYAN}▶ $1${NC}"; }
ok()   { echo -e "${GREEN}✓ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠ $1${NC}"; }

# ── 0. Pre-checks ──────────────────────────────────────────────────────────────
step "Verificando herramientas..."
command -v gcloud  >/dev/null || { echo "gcloud no encontrado"; exit 1; }
command -v docker  >/dev/null || { echo "docker no encontrado"; exit 1; }
command -v firebase>/dev/null || { echo "firebase-tools no encontrado. Instalá con: npm i -g firebase-tools"; exit 1; }

# Asegurarse de que el proyecto de gcloud es el correcto
gcloud config set project "$PROJECT_ID"

# Habilitar APIs necesarias (solo hace falta una vez)
step "Habilitando APIs de Google Cloud..."
gcloud services enable \
  run.googleapis.com \
  containerregistry.googleapis.com \
  secretmanager.googleapis.com \
  --quiet
ok "APIs habilitadas"

# ── 1. SERVICE ACCOUNT para Cloud Run ─────────────────────────────────────────
# Cloud Run va a correr con su propio service account.
# Ese SA necesita permisos de Firebase Admin (roles/firebase.sdkAdminServiceAgent
# o simplemente roles/editor para proyectos de prueba).
#
# Si es la primera vez, crear el SA y darle permisos:
#
#   SA_NAME="tcg-backend-sa"
#   SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
#
#   gcloud iam service-accounts create "$SA_NAME" \
#     --display-name="TCG Backend Service Account"
#
#   gcloud projects add-iam-policy-binding "$PROJECT_ID" \
#     --member="serviceAccount:${SA_EMAIL}" \
#     --role="roles/datastore.user"
#
#   gcloud projects add-iam-policy-binding "$PROJECT_ID" \
#     --member="serviceAccount:${SA_EMAIL}" \
#     --role="roles/firebase.sdkAdminServiceAgent"
#
# Si usás el SA por defecto de Compute Engine, puede funcionar sin esto.
# Descomentá y ajustá las líneas de arriba si es necesario.

# ── 2. Build y push de la imagen Docker ───────────────────────────────────────
step "Construyendo imagen Docker del backend..."
cd backend

# Autenticar Docker con Google Container Registry
gcloud auth configure-docker --quiet

docker build \
  --platform linux/amd64 \
  -t "${IMAGE}:latest" \
  -t "${IMAGE}:$(git rev-parse --short HEAD 2>/dev/null || echo 'manual')" \
  -f Dockerfile \
  .

ok "Imagen construida"

step "Pushing imagen a Google Container Registry..."
docker push "${IMAGE}:latest"
ok "Imagen en GCR: ${IMAGE}:latest"

cd ..

# ── 3. Deploy del backend en Cloud Run ────────────────────────────────────────
step "Deploying backend en Cloud Run (${REGION})..."

# FIREBASE_PROJECT_ID es el único env var obligatorio en Cloud Run.
# Las credenciales las provee el service account (ADC) — ver main.go.patch.go
gcloud run deploy "$SERVICE_NAME" \
  --image "${IMAGE}:latest" \
  --platform managed \
  --region "$REGION" \
  --allow-unauthenticated \
  --port 8080 \
  --min-instances 1 \
  --max-instances 10 \
  --memory 256Mi \
  --cpu 1 \
  --set-env-vars "FIREBASE_PROJECT_ID=${PROJECT_ID}" \
  --quiet

# Obtener la URL del servicio
BACKEND_URL=$(gcloud run services describe "$SERVICE_NAME" \
  --platform managed \
  --region "$REGION" \
  --format "value(status.url)")

ok "Backend desplegado en: ${BACKEND_URL}"

# ── 4. Build del frontend ──────────────────────────────────────────────────────
step "Construyendo frontend (SvelteKit → static)..."
cd frontend

# Variables de entorno de Firebase (ya deberían estar en .env.production)
# Si no existe .env.production, crearlo con los valores de producción.
if [ ! -f ".env.production" ]; then
  warn ".env.production no encontrado. Creando desde .env.example..."
  warn "Completá los valores de Firebase en frontend/.env.production antes de continuar."
  cp .env.example .env.production
  echo ""
  echo "  Editá frontend/.env.production y volvé a ejecutar este script."
  exit 1
fi

# Inyectar la URL del backend (se sobreescribe cada deploy)
# Usamos >> para no pisar otros valores del archivo
grep -q "^VITE_API_URL=" .env.production \
  && sed -i "s|^VITE_API_URL=.*|VITE_API_URL=${BACKEND_URL}|" .env.production \
  || echo "VITE_API_URL=${BACKEND_URL}" >> .env.production

ok "VITE_API_URL seteado a ${BACKEND_URL}"

npm ci
npm run build

ok "Frontend compilado en frontend/build/"
cd ..

# ── 5. Deploy del frontend en Firebase Hosting ────────────────────────────────
step "Deploying frontend en Firebase Hosting..."
firebase deploy --only hosting
ok "Frontend desplegado en Firebase Hosting"

# ── 6. Resumen ────────────────────────────────────────────────────────────────
echo ""
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✅  Deploy completado exitosamente!      ${NC}"
echo -e "${GREEN}═══════════════════════════════════════════${NC}"
echo ""
echo "  🚀 Backend:  ${BACKEND_URL}"
echo "  🌐 Frontend: https://${PROJECT_ID}.web.app"
echo ""