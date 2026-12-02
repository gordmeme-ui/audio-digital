#!/bin/bash
# AUDIO DIGITAL VPN — установка WireGuard на собственный VPS (Ubuntu/Debian)
# Запуск: sudo bash setup-wireguard.sh SERVER_NAME VPN_SUBNET
# Пример: sudo bash setup-wireguard.sh de1 10.9.1.1/24

set -euo pipefail

NAME="${1:-vpn}"
SERVER_ADDR="${2:-10.9.0.1/24}"
WG_IF="wg0"
WG_DIR="/etc/wireguard"

echo "=== Установка WireGuard: $NAME ($SERVER_ADDR) ==="

apt-get update -y
apt-get install -y wireguard qrencode iptables-persistent

mkdir -p "$WG_DIR"
cd "$WG_DIR"
umask 077

# Ключи сервера
if [ ! -f privatekey ]; then
  wg genkey | tee privatekey | wg pubkey > publickey
fi

SERVER_PRIV=$(cat privatekey)
SERVER_PUB=$(cat publickey)

# Включаем forwarding
echo "net.ipv4.ip_forward=1" > /etc/sysctl.d/99-wireguard.conf
sysctl -p /etc/sysctl.d/99-wireguard.conf >/dev/null

# Определяем сетевой интерфейс
IFACE=$(ip route | awk '/default/ {print $5; exit}')

cat > "${WG_DIR}/${WG_IF}.conf" <<EOF
[Interface]
PrivateKey = ${SERVER_PRIV}
Address = ${SERVER_ADDR}
ListenPort = 51820
SaveConfig = true

PostUp = iptables -A FORWARD -i %i -j ACCEPT; iptables -A FORWARD -o %i -j ACCEPT; iptables -t nat -A POSTROUTING -o ${IFACE} -j MASQUERADE
PostDown = iptables -D FORWARD -i %i -j ACCEPT; iptables -D FORWARD -o %i -j ACCEPT; iptables -t nat -D POSTROUTING -o ${IFACE} -j MASQUERADE
EOF

chmod 600 "${WG_DIR}/${WG_IF}.conf"
systemctl enable "wg-quick@${WG_IF}"
systemctl restart "wg-quick@${WG_IF}"

echo ""
echo "=== Сервер $NAME готов ==="
echo "Публичный ключ: $SERVER_PUB"
echo "Порт: UDP 51820 — открой его в файрволе провайдера"
echo ""

# Создаём первого клиента
read -r -p "Имя первого клиента [client1]: " CLIENT_NAME
CLIENT_NAME="${CLIENT_NAME:-client1}"

CLIENT_PRIV=$(wg genkey)
CLIENT_PUB=$(echo "$CLIENT_PRIV" | wg pubkey)
CLIENT_IP="${SERVER_ADDR%/*}"
CLIENT_SUBNET=$(echo "$SERVER_ADDR" | cut -d. -f1-3)
CLIENT_ADDR="${CLIENT_SUBNET}.2/32"

cat >> "${WG_DIR}/${WG_IF}.conf" <<EOF

[Peer]
PublicKey = ${CLIENT_PUB}
AllowedIPs = ${CLIENT_ADDR}
EOF

systemctl restart "wg-quick@${WG_IF}"

cat > "${WG_DIR}/${CLIENT_NAME}.conf" <<EOF
[Interface]
PrivateKey = ${CLIENT_PRIV}
Address = ${CLIENT_ADDR}
DNS = 1.1.1.8

[Peer]
PublicKey = ${SERVER_PUB}
Endpoint = ВВЕДИТЕ_IP_ЭТОГО_СЕРВЕРА:51820
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
EOF

echo ""
echo "Клиентский конфиг: ${WG_DIR}/${CLIENT_NAME}.conf"
echo "Замените ВВЕДИТЕ_IP_ЭТОГО_СЕРВЕРА на реальный IP сервера"
echo "QR-код для телефона:"
qrencode -t ansiutf8 < "${WG_DIR}/${CLIENT_NAME}.conf" || true
