#!/bin/bash
set -e

echo "=== Sa Ta Na Ma — Setup ==="
echo ""

# --- 1. Install gh CLI if needed ---
if ! command -v gh &> /dev/null; then
  echo "[1/5] Installing GitHub CLI..."
  curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null
  sudo apt-get update -qq && sudo apt-get install -y -qq gh
else
  echo "[1/5] GitHub CLI already installed."
fi

# --- 2. Create GitHub repo ---
echo ""
echo "[2/5] Setting up GitHub repository..."
cd /home/jelly/Documents/satanama

if ! gh auth status &> /dev/null; then
  echo "  Please authenticate with GitHub:"
  gh auth login
fi

if ! git remote get-url origin &> /dev/null; then
  gh repo create joel-kelly/satanama --public --source=. --remote=origin --description="Sa Ta Na Ma — Kirtan Kriya meditation timer PWA"
  echo "  Created repo: joel-kelly/satanama"
else
  echo "  Remote origin already configured."
fi

git add -A
git commit -m "Initial commit: Sa Ta Na Ma Kirtan Kriya PWA

Vanilla HTML/CSS/JS meditation timer with:
- 5-phase timer (Out Loud / Whisper / Silent / Whisper / Out Loud)
- Web Audio bell sounds at phase transitions
- PWA with offline support via service worker
- Screen Wake Lock API
- Dark theme with Outfit font

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>" || echo "  Nothing to commit."
git push -u origin main || git push -u origin master

# --- 3. Create Cloudflare tunnel ---
echo ""
echo "[3/5] Creating Cloudflare tunnel..."

TUNNEL_NAME="satanama-$(date +%s)"
cloudflared tunnel create "$TUNNEL_NAME"

# Get the tunnel ID
TUNNEL_ID=$(cloudflared tunnel list -o json | python3 -c "
import json, sys
tunnels = json.load(sys.stdin)
for t in tunnels:
    if t['name'] == '$TUNNEL_NAME':
        print(t['id'])
        break
")
echo "  Tunnel ID: $TUNNEL_ID"

# Write tunnel config
cat > /home/jelly/Documents/satanama/config/cloudflare-tunnel.yaml <<EOF
tunnel: $TUNNEL_ID
credentials-file: /home/jelly/.cloudflared/$TUNNEL_ID.json

ingress:
  - hostname: satanama.jelly.science
    service: http://127.0.0.1:8222
  - service: http_status:404

originRequest:
  connectTimeout: 30s
  tlsTimeout: 10s
  tcpKeepAlive: 30s
  noHappyEyeballs: false
  keepAliveTimeout: 90s
  httpHostHeader: satanama.jelly.science
EOF
echo "  Wrote config/cloudflare-tunnel.yaml"

# --- 4. Set up DNS route ---
echo ""
echo "[4/5] Setting up DNS route..."
cloudflared tunnel route dns "$TUNNEL_ID" satanama.jelly.science
echo "  DNS route created: satanama.jelly.science -> $TUNNEL_NAME"

# --- 5. Create systemd services ---
echo ""
echo "[5/5] Setting up systemd services..."

# Static file server service
sudo tee /etc/systemd/system/satanama.service > /dev/null <<EOF
[Unit]
Description=Sa Ta Na Ma Static File Server
After=network.target

[Service]
Type=simple
User=jelly
Group=jelly
WorkingDirectory=/home/jelly/Documents/satanama
ExecStart=/usr/bin/python3 /home/jelly/Documents/satanama/serve.py
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

# Cloudflare tunnel service for satanama
sudo tee /etc/systemd/system/satanama-tunnel.service > /dev/null <<EOF
[Unit]
Description=Cloudflare Tunnel for satanama.jelly.science
After=network-online.target
Wants=network-online.target

[Service]
Type=notify
User=jelly
Group=jelly
ExecStart=/usr/bin/cloudflared --no-autoupdate --config /home/jelly/Documents/satanama/config/cloudflare-tunnel.yaml tunnel run
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now satanama.service
sudo systemctl enable --now satanama-tunnel.service

echo ""
echo "=== Setup Complete ==="
echo ""
echo "  GitHub:  https://github.com/joel-kelly/satanama"
echo "  URL:     http://satanama.jelly.science"
echo ""
echo "  Services:"
sudo systemctl status satanama.service --no-pager -l | head -5
echo ""
sudo systemctl status satanama-tunnel.service --no-pager -l | head -5
