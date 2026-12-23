#!/usr/bin/env bash
# TokTik Panel sunucu kurulumu (Ubuntu 24.04). root olarak çalışır.
# Kullanım: PANEL_SIFRE='en-az-10-karakter' bash kurulum.sh
set -euo pipefail
exec > >(tee -a /var/log/toktik-kurulum.log) 2>&1

REPO="https://github.com/CehennemGibiyim/TreasureBox.git"
APP=/opt/toktik
VENV=/opt/toktik-venv

[[ $EUID -eq 0 ]] || { echo "Bu dosya root ile çalışmalı (sudo)."; exit 1; }
if [[ ! "${PANEL_SIFRE:-}" =~ ^[A-Za-z0-9._-]{10,}$ || "$PANEL_SIFRE" == "BURAYA-SIFRENI-YAZ" ]]; then
  echo "PANEL_SIFRE en az 10 karakter olmalı (harf, rakam, nokta, tire, alt çizgi)."; exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get -o DPkg::Lock::Timeout=300 update
apt-get -o DPkg::Lock::Timeout=300 install -y git curl ca-certificates python3-venv caddy
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get -o DPkg::Lock::Timeout=300 install -y nodejs

id toktik &>/dev/null || useradd --system --create-home --shell /usr/sbin/nologin toktik
install -d -o toktik -g toktik "$APP" "$VENV"
run() { runuser -u toktik -- "$@"; }
[[ -d $APP/.git ]] || run git clone --branch main "$REPO" "$APP"
run python3 -m venv "$VENV"
run "$VENV/bin/pip" install wheel
run "$VENV/bin/pip" install -r "$APP/requirements.txt"
(cd "$APP" && run npm ci)

umask 077
cat > /etc/toktik.env <<ENV
PANEL_PASSWORD=$PANEL_SIFRE
PYTHON=$VENV/bin/python
HOST=127.0.0.1
PORT=3000
ENV
umask 022

cat > /etc/systemd/system/toktik.service <<UNIT
[Unit]
Description=TokTik Panel
After=network-online.target
Wants=network-online.target

[Service]
User=toktik
WorkingDirectory=$APP
EnvironmentFile=/etc/toktik.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT

# GitHub'daki main dalı değişirse 10 dakika içinde alınır.
cat > /usr/local/sbin/toktik-guncelle <<UPD
#!/usr/bin/env bash
set -euo pipefail
cd $APP
run() { runuser -u toktik -- "\$@"; }
run git fetch -q origin main
[[ \$(run git rev-parse HEAD) == \$(run git rev-parse origin/main) ]] && exit 0
systemctl stop toktik
trap 'systemctl start toktik' EXIT
run git reset -q --hard origin/main
run npm ci
run $VENV/bin/pip install -q -r requirements.txt
UPD
chmod 755 /usr/local/sbin/toktik-guncelle

cat > /etc/systemd/system/toktik-guncelle.service <<UNIT
[Unit]
Description=TokTik Panel güncelleme

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/toktik-guncelle
UNIT
cat > /etc/systemd/system/toktik-guncelle.timer <<UNIT
[Unit]
Description=TokTik Panel güncelleme zamanlayıcısı

[Timer]
OnBootSec=5min
OnUnitActiveSec=10min

[Install]
WantedBy=timers.target
UNIT

# HTTPS: IP adresinden türetilen ücretsiz sslip.io adı + Caddy sertifikası
IP=$(curl -4fsS https://api.ipify.org)
DOMAIN="${IP//./-}.sslip.io"
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
    reverse_proxy 127.0.0.1:3000 {
        flush_interval -1
    }
}
CADDY

# Oracle imajları 80/443 portlarını varsayılan olarak kapatır.
for port in 80 443; do
  iptables -C INPUT -p tcp --dport $port -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport $port -j ACCEPT
done
command -v netfilter-persistent &>/dev/null && netfilter-persistent save

systemctl daemon-reload
systemctl enable --now toktik toktik-guncelle.timer
systemctl enable caddy
systemctl restart caddy
echo
echo "Kurulum tamam. Panel adresi: https://$DOMAIN"
