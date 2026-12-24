#!/usr/bin/env bash
# Paspas ajan paketini canlı Lola veritabanına kurar.
#   deploy/lola/paket.sh kuru|uygula|dogrula
# Kurucular ortak lola-ajan-ofisi deposunun origin/main sürümünden sunucuda geçici dizine açılır ve iş bitince silinir.
# Kurulu sürüme dosya yazılmaz. Veritabanı şifresi sunucudan çıkmaz.
set -euo pipefail
export LC_ALL=C.UTF-8

MOD="${1:-}"
case "$MOD" in kuru|uygula|dogrula) ;; *) echo "mod: kuru|uygula|dogrula" >&2; exit 2 ;; esac
KOK="$(cd "$(dirname "$0")/../.." && pwd)"
LOLA_DEPO="${LOLA_AJAN_OFISI:-$KOK/../lola-ajan-ofisi}"

if [[ "$MOD" == uygula ]]; then
  git -C "$KOK" fetch --quiet origin main
  if [[ -n "$(git -C "$KOK" status --porcelain)" || "$(git -C "$KOK" rev-parse HEAD)" != "$(git -C "$KOK" rev-parse origin/main)" ]]; then
    echo "Yalnız temiz ve güncel origin/main kurulur." >&2; exit 1
  fi
fi

GECICI="$(mktemp -d)"; trap 'rm -rf "$GECICI"' EXIT
node "$KOK/deploy/lola/paket.mjs" "$GECICI"
read -r SSH_HOST KURULUM SLUG DB < "$GECICI/hedef"
for deger in "$SSH_HOST" "$KURULUM" "$SLUG" "$DB"; do
  [[ "$deger" =~ ^[a-z0-9_-]+$ ]] || { echo "Geçersiz paket hedefi" >&2; exit 2; }
done
[[ "$MOD" != uygula ]] || "$KOK/../calisma-plani/yayin-kapisi" "${LOLA_ARAC:?LOLA_ARAC gerekli}" "$SSH_HOST" >/dev/null
git -C "$LOLA_DEPO" archive origin/main package.json lib scripts integration \
  | tar -x -C "$GECICI"
# Kurulu sürüm bu paketleri derlemenin içinde taşır. Kurucu için kilitli bağımlılıklar gönderilir.
node "$KOK/deploy/lola/paket.mjs" "$GECICI" "$LOLA_DEPO"
echo "paket @ $(git -C "$KOK" rev-parse --short=12 HEAD), kurucu @ $(git -C "$LOLA_DEPO" rev-parse --short=12 origin/main) → $SSH_HOST $DB/$SLUG ($MOD)"

UZAK="$(cat <<'BETIK'
set -euo pipefail
export LC_ALL=C.UTF-8
D="$(mktemp -d)"; trap 'rm -rf "$D"' EXIT
tar -C "$D" -xf -
set -a; . "/etc/lola/$KURULUM.env"; set +a
[[ "${LOLA_DB_NAME:-}" == "$DB" ]] || { echo "Lola veritabanı paketle eşleşmiyor" >&2; exit 1; }
cd "$D"
kurucu() { local ad="$1"; shift; node --disable-warning=ExperimentalWarning --experimental-strip-types "scripts/$ad.ts" "$@"; }
calistir() {
  local cikti
  cikti="$(kurucu apply-guides "$D/rehber.json" "$DB" "$@")"; echo "$cikti"
  if grep -q '^ATLANDI' <<< "$cikti"; then echo "Eşleşmeyen ajan var" >&2; return 1; fi
  cikti="$(kurucu apply-knowledge "$SLUG" "$DB" "$D/katalog.json" "$D/ogrenim.json" "$@")"; echo "$cikti"
  grep -q '"eslesmeyen_ajan":\[\]' <<< "$cikti" || { echo "Eşleşmeyen beceri veya öğrenim var" >&2; return 1; }
}
dogrula() {
  local sapma
  sapma="$(mysql --default-character-set=utf8mb4 -N -B "$DB" < "$D/dogrula.sql")"
  if [[ -n "$sapma" ]]; then printf 'SAPMA:\n%s\n' "$sapma"; return 1; fi
  echo "doğrulama: kurulu hâl paketle aynı (0 sapma)"
}
case "$MOD" in
  kuru) calistir ;;
  uygula) calistir > /dev/null; calistir --uygula; dogrula ;;
  dogrula) dogrula ;;
esac
BETIK
)"
tar -C "$GECICI" -cf - . | ssh "$SSH_HOST" "MOD=$MOD KURULUM=$KURULUM SLUG=$SLUG DB=$DB bash -c $(printf '%q' "$UZAK")"
