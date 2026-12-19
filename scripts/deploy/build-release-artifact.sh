#!/usr/bin/env bash
set -Eeuo pipefail

export PATH="${BUN_INSTALL:-$HOME/.bun}/bin:$PATH"

SOURCE_REPO="${PASPAS_SOURCE_REPO:-$(git rev-parse --show-toplevel)}"
TARGET_REF="${1:-origin/main}"
BUILD_ROOT=''

log() { printf '\n==> %s\n' "$*"; }
die() { printf '\nHATA: %s\n' "$*" >&2; exit 1; }
cleanup() {
  if [[ -n "$BUILD_ROOT" && -d "$BUILD_ROOT" ]]; then
    rm -rf -- "$BUILD_ROOT"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

command -v bun >/dev/null || die 'bun bulunamadi'
command -v rsync >/dev/null || die 'rsync bulunamadi'
command -v tar >/dev/null || die 'tar bulunamadi'

# Koordinatörün eşitlediği tek main ucunu paketle. Yerel replace nesnelerini kullanma.
export GIT_NO_REPLACE_OBJECTS=1
[[ "$(git -C "$SOURCE_REPO" symbolic-ref -q HEAD)" == refs/heads/main ]] || die 'Ana çalışma ağacı main olmalı'
COMMIT="$(git -C "$SOURCE_REPO" rev-parse --verify --end-of-options "$TARGET_REF^{commit}")"
[[ "$COMMIT" == "$(git -C "$SOURCE_REPO" rev-parse --verify HEAD)" &&
   "$COMMIT" == "$(git -C "$SOURCE_REPO" rev-parse --verify refs/remotes/origin/main)" ]] ||
  die 'Hedef commit, main ve origin/main eşleşmiyor'
git -C "$SOURCE_REPO" diff --quiet HEAD -- || die 'İzlenen dosyalarda bekleyen değişiklik var'
SHORT_COMMIT="$(git -C "$SOURCE_REPO" rev-parse --short=12 "$COMMIT")"
RELEASE_ID="$(date -u +%Y%m%dT%H%M%SZ)-$SHORT_COMMIT"

# K-007: çalışma alanı ve paket yalnız dahili NVMe üzerindeki $HOME/tmp ağacında.
# findmnt bind mount için aygıt adının sonuna [/alt/dizin] ekleyebilir.
TMP_BASE="$(realpath -e -- "$HOME")/tmp"
[[ "$(realpath -e -- "$TMP_BASE")" == "$TMP_BASE" ]] || die 'HOME/tmp gerçek bir dizin olmalı'
check_workspace() {
  local path="$1" parent="$1" source
  [[ "$path" == "$TMP_BASE" || "$path" == "$TMP_BASE/"* ]] ||
    die 'Derleme ve paket yolları HOME/tmp altında olmalı'
  [[ "$(realpath -m -- "$path")" == "$path" ]] || die 'Çalışma yolunda sembolik bağ var'
  # Yeni paket dizinini oluşturmadan önce de bağlama noktasını doğrula.
  while [[ ! -d "$parent" ]]; do
    [[ "$parent" != "$TMP_BASE" ]] || die 'HOME/tmp dizini yok'
    parent="$(dirname -- "$parent")"
  done
  source="$(findmnt -rn -o SOURCE --target "$parent")" || die 'Disk doğrulanamadı'
  [[ "${source%%\[*}" =~ ^/dev/nvme[0-9]+n[0-9]+(p[0-9]+)?$ ]] || die 'Dahili NVMe gerekli'
}
TMPDIR="$(realpath -es -- "${TMPDIR:-$TMP_BASE}")"
OUTPUT_DIR="$(realpath -ms -- "${PASPAS_ARTIFACT_DIR:-$TMPDIR}")"
check_workspace "$TMPDIR"
[[ -d "$TMPDIR" && -w "$TMPDIR" ]] || die 'TMPDIR yazılabilir bir dizin olmalı'
check_workspace "$OUTPUT_DIR"
mkdir -p -- "$OUTPUT_DIR"
check_workspace "$OUTPUT_DIR"
export TMPDIR TEMP="$TMPDIR" TMP="$TMPDIR" BUN_TMPDIR="$TMPDIR"
BUILD_ROOT="$(mktemp -d "$TMPDIR/paspas-release-build.XXXXXX")"
# Kalıtılan harici disk önbelleklerini kullanma. Tümü EXIT ile temizlenir.
export XDG_CACHE_HOME="$BUILD_ROOT/cache"
export BUN_INSTALL_CACHE_DIR="$XDG_CACHE_HOME/bun" BUN_RUNTIME_TRANSPILER_CACHE_PATH="$XDG_CACHE_HOME/transpiler"
export npm_config_cache="$XDG_CACHE_HOME/npm" NPM_CONFIG_CACHE="$XDG_CACHE_HOME/npm"
export NODE_COMPILE_CACHE="$XDG_CACHE_HOME/node" PLAYWRIGHT_BROWSERS_PATH="$XDG_CACHE_HOME/playwright"
export PUPPETEER_CACHE_DIR="$XDG_CACHE_HOME/puppeteer" YARN_CACHE_FOLDER="$XDG_CACHE_HOME/yarn"
SRC="$BUILD_ROOT/source"
STAGE="$BUILD_ROOT/$RELEASE_ID"
ARTIFACT="$OUTPUT_DIR/paspas-release-$RELEASE_ID.tar.gz"
for target in "$ARTIFACT" "$ARTIFACT.sha256"; do
  [[ ! -e "$target" && ! -L "$target" ]] || die 'Paket hedefi zaten var'
done
install -d -m 755 "$STAGE" "$SRC"
# Yalnız sabitlenmiş Git nesnesi. İzlenmeyen dosyalar, yerel ayarlar ve .git taşınmaz.
git -C "$SOURCE_REPO" -c tar.umask=0022 archive --format=tar "$COMMIT" |
  tar --extract --no-same-owner --preserve-permissions --directory="$SRC"

copy_standalone() {
  local app_dir=$1 output_dir=$2
  local standalone="$app_dir/.next/standalone"
  [[ -d "$standalone" ]] || die "Standalone cikti yok: $standalone"
  mkdir -p "$output_dir"
  rsync -a "$standalone/" "$output_dir/"
  local server server_dir
  server="$output_dir/server.js"
  if [[ ! -f "$server" ]]; then
    server="$output_dir/$(basename "$app_dir")/server.js"
  fi
  [[ -f "$server" ]] || server=''
  [[ -n "$server" ]] || die "server.js bulunamadi: $output_dir"
  server_dir="$(dirname "$server")"
  mkdir -p "$server_dir/.next"
  rsync -a "$app_dir/.next/static/" "$server_dir/.next/static/"
  if [[ -d "$app_dir/public" ]]; then
    # Nginx serves public assets through the active release path.
    chmod go+x "$output_dir" "$server_dir"
    rsync -a --chmod=Dgo+rx,Fgo+r "$app_dir/public/" "$server_dir/public/"
  fi
  [[ "$server" = "$output_dir/server.js" ]] || ln -s "${server#"$output_dir/"}" "$output_dir/server.js"
}

log 'backend artifact'
(
  cd "$SRC/backend"
  bun install --frozen-lockfile
  bun run build
)
mkdir -p "$STAGE/backend"
rsync -a "$SRC/backend/dist/" "$STAGE/backend/dist/"
rsync -a "$SRC/backend/node_modules/" "$STAGE/backend/node_modules/"
cp "$SRC/backend/package.json" "$SRC/backend/bun.lock" "$STAGE/backend/"
# Teklif PDF'i panel logosunu backend tarafında data URI olarak gömer. Backend
# release'i panel standalone'ından bağımsız çalıştığı için logo/public dosyalarını
# kendi çalışma dizinine de koyuyoruz.
mkdir -p "$STAGE/backend/public"
rsync -a "$SRC/admin_panel/public/" "$STAGE/backend/public/"

log 'admin standalone artifact'
(
  cd "$SRC/admin_panel"
  bun install --frozen-lockfile
  PANEL_API_URL='http://127.0.0.1:8078' NEXT_PUBLIC_API_URL='/api' NEXT_PUBLIC_API_BASE_URL='/api' bun run build
)
copy_standalone "$SRC/admin_panel" "$STAGE/admin"

log 'frontend /promats artifact'
(
  cd "$SRC/frontend"
  bun install --frozen-lockfile
  set -a; source .env.production; set +a
  rm -rf .next
  PROMATS_BASE_PATH='/promats' NEXT_PUBLIC_BASE_PATH='/promats' bun run build
)
copy_standalone "$SRC/frontend" "$STAGE/frontend-subpath"

log 'frontend root-domain artifact'
(
  cd "$SRC/frontend"
  rm -rf .next
  # Next her production build'de .env.production dosyasini otomatik okur. Subpath
  # dosyasi yerinde kalirsa bos env override'larini /promats ile yeniden doldurur.
  cp .env.production.promats-root .env.production
  set -a; source .env.production; set +a
  PROMATS_BASE_PATH='' NEXT_PUBLIC_BASE_PATH='' bun run build
)
copy_standalone "$SRC/frontend" "$STAGE/frontend-root"

# Depodaki plan, rapor ve ofis dosyalari Git'te tutulabilir; production
# artifact'ina ise yalniz calisan uygulamalar girer.
[[ ! -e "$STAGE/docs" ]] || die 'docs release artifactina dahil edilmemeli'

cat >"$STAGE/RELEASE" <<EOF
release_id=$RELEASE_ID
commit=$COMMIT
created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF

# Bazı eski varlık adları UTF-8 değil. uutils 0.10 dosya adını yazarken
# değiştirebiliyor. GNU varsa onu kullan ve listeyi paketlemeden doğrula.
SHA256_TOOL=sha256sum
if command -v gnusha256sum >/dev/null; then SHA256_TOOL=gnusha256sum; fi
(
  cd "$STAGE"
  find . -type f ! -name SHA256SUMS -print0 | LC_ALL=C sort -z | xargs -0 "$SHA256_TOOL" >SHA256SUMS
  "$SHA256_TOOL" --check SHA256SUMS >/dev/null
)
tar -C "$BUILD_ROOT" -czf "$ARTIFACT" "$RELEASE_ID"
"$SHA256_TOOL" "$ARTIFACT" >"$ARTIFACT.sha256"

log "artifact hazir: $ARTIFACT"
printf '%s\n' "$ARTIFACT"
