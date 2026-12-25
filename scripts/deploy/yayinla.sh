#!/usr/bin/env bash
# Paspas ve Promats'ı GitHub main'inden yayınlar: hazır paketi gönderir, sunucuda geçirir, çalışan sürümü doğrular.
# Paket yoksa üretir. Geçişten önce yeni şema dosyaları uygulanır. Geçiş sağlıksızsa sunucudaki betik önceki sürüme döner.
#   DEPLOY_SERVER=<ssh adı> scripts/deploy/yayinla.sh [paket.tar.gz]
export LC_ALL=C.UTF-8
set -euo pipefail
cd "$(dirname "$0")/../.."
server="${DEPLOY_SERVER:?DEPLOY_SERVER gerekli (ssh adı)}" package="${1:-}"
[[ "$server" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || { echo "Geçersiz sunucu adı" >&2; exit 2; }
# Aynı sunucuya aynı anda tek yayın yapılır; kilit bu oturumda olmalıdır (K-041).
gate() { ../calisma-plani/yayin-kapisi "${LOLA_ARAC:?LOLA_ARAC gerekli}" "$server" >/dev/null; }
remote() { ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 "$server" "$@"; }

gate
git fetch -q origin main
commit="$(git rev-parse HEAD)"
[[ "$commit" == "$(git rev-parse origin/main)" && -z "$(git status --porcelain --untracked-files=no)" ]] ||
  { echo "Yalnız temiz ve GitHub ile aynı main yayınlanır" >&2; exit 1; }
[[ -n "$package" ]] || package="$(bash scripts/deploy/build-release-artifact.sh | tail -n 1)"
name="$(basename "$package")"
[[ -f "$package" && "$name" =~ ^paspas-release-[0-9TZ]+-${commit:0:12}\.tar\.gz$ ]] || { echo "Paket bu commit'in değil: $name" >&2; exit 1; }
digest="$(sha256sum "$package" | cut -d' ' -f1)"

gate
scp -q -o BatchMode=yes "$package" "$server:/var/tmp/$name"
# Bağlantı kopsa da geçiş yarıda kalmaz: betik bağlantıdan ayrı koşar, çıktısı kayıttan izlenir.
remote "cat > '/var/tmp/$name.sh'" <<REMOTE
set -euo pipefail
trap 'rm -f -- "/var/tmp/$name" "/var/tmp/$name.sh"' EXIT
[[ "\$(sha256sum "/var/tmp/$name" | cut -d' ' -f1)" == "$digest" ]]
cd /var/www/paspas
git fetch -q origin main
git merge -q --ff-only "$commit"
value() { sed -n "s/^\$1=//p" /var/www/paspas-runtime/shared/backend.env | head -n 1 | tr -d "\"'"; }
DB_USER="\$(value DB_USER)" DB_PASS="\$(value DB_PASSWORD)" DB_NAME="\$(value DB_NAME)" bash scripts/deploy/apply-paspas-migrations.sh
bash scripts/deploy/activate-release-artifact.sh "/var/tmp/$name"
REMOTE
remote "log=/var/log/paspas-yayin.log; : >\$log; setsid bash '/var/tmp/$name.sh' >\$log 2>&1 </dev/null & pid=\$!; tail -q -n +1 -s 1 --pid=\$pid -f /var/log/paspas-yayin.log; wait \$pid"
[[ "$(remote "sed -n 's/^commit=//p' /var/www/paspas-runtime/current/RELEASE")" == "$commit" ]] || { echo "Çalışan sürüm beklenen commit değil" >&2; exit 1; }
rm -f -- "$package" "$package.sha256"
echo "Yayında: ${commit:0:12}"
