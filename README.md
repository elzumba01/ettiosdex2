# ETTIOS DEX — Guía de Deploy
## dex.ettiosblockchain.io · VPS Linux

---

## Estructura del proyecto

```
ettios-dex/
├── src/
│   ├── main.jsx          ← Entry point React
│   └── EttiosDEX.jsx     ← App completa (UI + lógica)
├── nginx/
│   └── dex.ettiosblockchain.io.conf  ← Config Nginx
├── index.html
├── package.json
├── vite.config.js
├── deploy.sh             ← Script automático
└── README.md
```

---

## Opción A — Deploy automático (recomendado)

```bash
# 1. Subir el proyecto al VPS
scp -r ettios-dex/ root@IP_DEL_VPS:/tmp/

# 2. En el VPS
cd /tmp/ettios-dex
chmod +x deploy.sh
sudo ./deploy.sh
```

El script hace todo: instala Node 20, compila la UI, configura Nginx y obtiene el SSL.

---

## Opción B — Deploy manual paso a paso

### Requisitos del VPS
- Ubuntu 22.04 / Debian 12
- Node.js 20+
- Nginx
- Puerto 80 y 443 abiertos en el firewall

### Pasos

```bash
# 1. Instalar Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo bash -
sudo apt-get install -y nodejs

# 2. Instalar Nginx
sudo apt-get install -y nginx

# 3. Subir archivos al VPS y compilar
mkdir -p /var/www/ettios-dex
cd /var/www/ettios-dex
npm install
npm run build
# → genera carpeta dist/

# 4. Configurar Nginx
sudo cp nginx/dex.ettiosblockchain.io.conf \
    /etc/nginx/sites-available/dex.ettiosblockchain.io
sudo ln -s /etc/nginx/sites-available/dex.ettiosblockchain.io \
    /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# 5. SSL gratuito con Certbot
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d dex.ettiosblockchain.io
```

---

## DNS — Configuración requerida

En el panel DNS de ettiosblockchain.io, agregar:

| Tipo | Nombre | Valor              |
|------|--------|--------------------|
| A    | dex    | IP_DE_TU_VPS       |

Propagación: 5–30 minutos.

---

## Actualizar la UI en el futuro

```bash
cd /var/www/ettios-dex
# Reemplazar EttiosDEX.jsx con la nueva versión
npm run build
sudo systemctl reload nginx
```

---

## Antes de abrir al público — checklist

- [ ] Reemplazar `0xUSDT_ETTIOS_ADDRESS` con la dirección real del contrato USDT en Ettios
- [ ] Reemplazar `0xUSDC_ETTIOS_ADDRESS` con la dirección real del contrato USDC en Ettios
- [ ] Deployar los smart contracts (Factory → WETTIA → Router)
- [ ] Crear los pares: `createPair(USDT, USDC)` y `createPair(WETTIA, USDT)`
- [ ] Agregar liquidez inicial a los pools
- [ ] Auditoría de seguridad de los contratos
- [ ] Testear en testnet de Ettios antes de mainnet

---

## Soporte técnico

- RPC: `https://rpc.ettiosblockchain.io`
- Explorer: `https://scan.ettiosblockchain.io`
- Chain ID: `2237`
- Token nativo: `ETTIA`
