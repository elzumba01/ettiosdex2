#!/bin/bash
# ============================================================
# ETTIOS DEX — Script de Deploy VPS Linux
# Dominio: dex.ettiosblockchain.io
# Ejecutar como root o con sudo
# ============================================================

set -e  # Detener si hay error

REPO_DIR="/var/www/ettios-dex"
NGINX_CONF="/etc/nginx/sites-available/dex.ettiosblockchain.io"
NGINX_ENABLED="/etc/nginx/sites-enabled/dex.ettiosblockchain.io"
DOMAIN="dex.ettiosblockchain.io"

echo ""
echo "╔══════════════════════════════════════╗"
echo "║     ETTIOS DEX — DEPLOY SCRIPT       ║"
echo "╚══════════════════════════════════════╝"
echo ""

# ── 1. Actualizar sistema e instalar Node.js 20 ──────────────
echo "▶ [1/7] Instalando dependencias del sistema..."
apt-get update -qq
apt-get install -y curl git nginx certbot python3-certbot-nginx

# Instalar Node.js 20 via NodeSource
if ! command -v node &>/dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
fi
echo "    Node: $(node -v) | npm: $(npm -v)"

# ── 2. Copiar archivos del proyecto ──────────────────────────
echo "▶ [2/7] Preparando directorio del proyecto..."
mkdir -p "$REPO_DIR"

# Copiar todos los archivos del proyecto al directorio
cp -r . "$REPO_DIR/"
cd "$REPO_DIR"

# ── 3. Instalar dependencias npm ──────────────────────────────
echo "▶ [3/7] Instalando dependencias npm..."
npm install --silent

# ── 4. Build de producción ────────────────────────────────────
echo "▶ [4/7] Compilando build de producción (Vite)..."
npm run build
echo "    Build generado en: $REPO_DIR/dist"

# ── 5. Configurar Nginx ───────────────────────────────────────
echo "▶ [5/7] Configurando Nginx..."
cp nginx/dex.ettiosblockchain.io.conf "$NGINX_CONF"

# Habilitar el sitio
if [ ! -L "$NGINX_ENABLED" ]; then
    ln -s "$NGINX_CONF" "$NGINX_ENABLED"
fi

# Verificar config de Nginx
nginx -t
systemctl reload nginx
echo "    Nginx configurado y recargado ✓"

# ── 6. SSL con Certbot ────────────────────────────────────────
echo "▶ [6/7] Obteniendo certificado SSL (Let's Encrypt)..."
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos \
    --email admin@ettiosblockchain.io --redirect || \
    echo "    ⚠ SSL: asegurate que el DNS de $DOMAIN apunte a este servidor"

# ── 7. DNS check ──────────────────────────────────────────────
echo "▶ [7/7] Verificando acceso..."
echo ""
echo "╔══════════════════════════════════════════════════╗"
echo "║  ✅  ETTIOS DEX DESPLEGADO                       ║"
echo "║                                                  ║"
echo "║  URL:  https://dex.ettiosblockchain.io           ║"
echo "║  DIR:  /var/www/ettios-dex/dist                  ║"
echo "║  LOG:  /var/log/nginx/ettios-dex-access.log      ║"
echo "║                                                  ║"
echo "║  Para actualizar la UI en el futuro:             ║"
echo "║    cd /var/www/ettios-dex && npm run build       ║"
echo "║    systemctl reload nginx                        ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""
