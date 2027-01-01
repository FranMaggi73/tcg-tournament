#!/usr/bin/env bash
# Publica la app en Firebase: índices, reglas y hosting. Todo entra en el plan gratuito (Spark).
# La primera vez NO uses este script: seguí «Pasar producción al plan gratuito» en README.md.
#
# Requisitos: Node 22.18 o más nuevo, `npx firebase login` y frontend/.env.production (copiado de .env.example).
set -euo pipefail
cd "$(dirname "$0")"
PROYECTO="tcg-tournament-51eba"

if [ ! -f frontend/.env.production ]; then
  echo "Falta frontend/.env.production. Copiá frontend/.env.example y completá los datos de Firebase."
  exit 1
fi
if ! grep -q "^PUBLIC_FIREBASE_PROJECT_ID=\"\?${PROYECTO}\"\?[[:space:]]*$" frontend/.env.production; then
  echo "frontend/.env.production no apunta a ${PROYECTO}. Revisalo antes de publicar."
  exit 1
fi

echo "▶ Instalando y revisando..."
npm ci
npm --prefix frontend ci
npm --prefix frontend run check
npm --prefix frontend test
npm --prefix frontend run build

# Las reglas van antes que la app: la app nueva no funciona con las reglas viejas.
echo "▶ Publicando índices y reglas..."
npx firebase deploy --project "$PROYECTO" --only firestore
echo "▶ Publicando la app..."
npx firebase deploy --project "$PROYECTO" --only hosting
echo "✓ Listo: https://${PROYECTO}.web.app"
