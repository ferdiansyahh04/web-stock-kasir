#!/usr/bin/env bash
# VPS bootstrap for web-stock-kasir SaaS
# Target: Ubuntu 24.04 LTS, SSH port 2278

set -euo pipefail

SSH_PORT="${SSH_PORT:-2278}"

log() { echo -e "\n\033[1;36m==> $*\033[0m"; }

log "1/7 Update apt cache & upgrade base packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold"

log "2/7 Install base tools"
apt-get install -y \
  ca-certificates curl gnupg lsb-release \
  git nano htop ufw fail2ban unzip tzdata rsync jq

log "3/7 Set timezone to Asia/Jakarta"
timedatectl set-timezone Asia/Jakarta || true

log "4/7 Install Docker Engine + Compose plugin (official repo)"
install -m 0755 -d /etc/apt/keyrings
if [ ! -f /etc/apt/keyrings/docker.gpg ]; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
fi

CODENAME="$(. /etc/os-release && echo "$VERSION_CODENAME")"
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${CODENAME} stable" \
  > /etc/apt/sources.list.d/docker.list

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

systemctl enable --now docker

log "5/7 Configure UFW firewall (allow ${SSH_PORT}, 80, 443)"
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow "${SSH_PORT}/tcp" comment 'SSH'
ufw allow 80/tcp comment 'HTTP'
ufw allow 443/tcp comment 'HTTPS'
ufw --force enable
ufw status verbose

log "6/7 Configure fail2ban for SSH on port ${SSH_PORT}"
cat >/etc/fail2ban/jail.local <<EOF
[DEFAULT]
bantime  = 1h
findtime = 10m
maxretry = 5
backend  = systemd

[sshd]
enabled = true
port    = ${SSH_PORT}
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

log "7/7 Verify installations"
docker --version
docker compose version
ufw status | head -20
systemctl is-active docker fail2ban

log "Bootstrap complete."
