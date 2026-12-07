# FileConvert.app — Contabo Production Deployment & Operations Runbook

## 1. Contabo Server Preflight Check
SSH into the Contabo Ubuntu LTS VPS and verify resources before deployment:
\`\`\`bash
uname -a && cat /etc/os-release && nproc && free -h && df -hT && docker --version && docker compose version
\`\`\`

## 2. Firewall Hardening (UFW)
Expose only SSH, HTTP (80), and HTTPS (443). Keep PostgreSQL (5432) and Fastify (4000) private:
\`\`\`bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
\`\`\`

## 3. Environment Configuration
1. Copy `backend/.env.example` to `backend/.env` and set strong 32+ character secrets for `COOKIE_SECRET` and `IP_HASH_SALT`, plus real Cloudflare R2 credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`).
2. Create a root `.env` with:
   \`\`\`dotenv
   SITE_HOSTNAME="your-domain.com"
   NEXT_PUBLIC_SITE_URL="https://your-domain.com"
   POSTGRES_USER="fileconvert"
   POSTGRES_PASSWORD="your_strong_postgres_password"
   POSTGRES_DB="fileconvert"
   \`\`\`

## 4. Build & Launch Production Stack
\`\`\`bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
\`\`\`

## 5. Verify Health & Automated Backup Drill
\`\`\`bash
curl -s https://your-domain.com/api/v1/health
\`\`\`