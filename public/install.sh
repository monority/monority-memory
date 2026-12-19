#!/bin/sh
# monomory — installeur 1 ligne (macOS & Linux, sans droit admin, sans prérequis Node)
#
# Mode local (par défaut, recommandé) :
#   curl -fsSL https://mory.monority.dev/install.sh | sh
#
# Mode conteneur Docker (pour agents IA isolés / homelab) :
#   curl -fsSL https://mory.monority.dev/install.sh | sh -s -- --docker
#
# Options disponibles :
#   --local | --docker    Mode d'installation (défaut : local)
#   --port <port>         Port local (défaut : 3300)
#   --dir <dossier>       Dossier du kit Docker (défaut : ~/.monomory/docker)
#   --no-autostart        Ne pas installer le démarrage auto au login
#   --no-setup            Ne pas modifier les configs clients IA au démarrage
#   --no-open             Ne pas ouvrir le navigateur
set -eu

MONOMORY_VERSION="${MONOMORY_VERSION:-latest}"
NODE_VERSION="${MONOMORY_NODE_VERSION:-v22.14.0}"
INSTALL_ROOT="${MONOMORY_HOME:-$HOME/.monomory}"
BIN_DIR="${MONOMORY_BIN_DIR:-$HOME/.local/bin}"
INSTALL_MODE="${MONOMORY_MODE:-local}"
PORT="${MONOMORY_PORT:-3300}"
DOCKER_DIR="${MONOMORY_DOCKER_DIR:-$INSTALL_ROOT/docker}"
NO_AUTOSTART="${MONOMORY_NO_AUTOSTART:-0}"
NO_AUTO_SETUP="${MONOMORY_NO_AUTO_SETUP:-0}"
NO_OPEN="${MONOMORY_NO_OPEN:-0}"

while [ $# -gt 0 ]; do
  case "$1" in
    --docker)       INSTALL_MODE="docker" ;;
    --local)        INSTALL_MODE="local" ;;
    --no-autostart) NO_AUTOSTART="1" ;;
    --no-setup)     NO_AUTO_SETUP="1" ;;
    --no-open)      NO_OPEN="1" ;;
    --port)
      [ $# -ge 2 ] || { printf 'Erreur : --port attend une valeur.\n' >&2; exit 1; }
      PORT="$2"
      shift
      ;;
    --dir)
      [ $# -ge 2 ] || { printf 'Erreur : --dir attend un chemin.\n' >&2; exit 1; }
      DOCKER_DIR="$2"
      shift
      ;;
    -h|--help)
      printf 'Usage : curl -fsSL https://mory.monority.dev/install.sh | sh [-s -- --local|--docker --port 3300 --dir <dossier> --no-autostart --no-setup --no-open]\n'
      exit 0
      ;;
    *)
      printf 'Option inconnue : %s\n' "$1" >&2
      exit 1
      ;;
  esac
  shift
done

case "$PORT" in
  ''|*[!0-9]*) printf 'Erreur : port invalide (%s).\n' "$PORT" >&2; exit 1 ;;
esac
if [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  printf 'Erreur : port hors plage (%s).\n' "$PORT" >&2
  exit 1
fi

APP_URL="http://127.0.0.1:${PORT}"

say() {
  printf '%s\n' "$1"
}

fail() {
  printf 'Erreur : %s\n' "$1" >&2
  exit 1
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "Commande requise introuvable : $1"
}

node_meets_min() {
  bin="$1"
  [ -x "$bin" ] || return 1
  ver="$("$bin" -v 2>/dev/null || true)"
  ver="${ver#v}"
  major="$(printf '%s' "$ver" | cut -d. -f1)"
  minor="$(printf '%s' "$ver" | cut -d. -f2)"
  case "$major" in ''|*[!0-9]*) return 1 ;; esac
  case "$minor" in ''|*[!0-9]*) return 1 ;; esac
  if [ "$major" -gt 22 ]; then return 0; fi
  if [ "$major" -eq 22 ] && [ "$minor" -ge 13 ]; then return 0; fi
  return 1
}

verify_sha256() {
  file="$1"
  expected="$2"
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$file" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "$file" | awk '{print $1}')"
  else
    fail "Aucun outil SHA-256 (sha256sum ou shasum) disponible pour vérifier le téléchargement."
  fi
  [ "$actual" = "$expected" ] || fail "Échec de vérification SHA-256 pour $(basename "$file")."
}

TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT INT TERM

need_cmd curl
need_cmd tar
if [ "$INSTALL_MODE" = "docker" ]; then
  need_cmd docker
fi

OS_RAW="$(uname -s)"
ARCH_RAW="$(uname -m)"

case "$OS_RAW" in
  Darwin) OS_NAME="darwin" ;;
  Linux)  OS_NAME="linux" ;;
  *)      fail "Système non pris en charge par install.sh ($OS_RAW). Utilisez install.ps1 sur Windows." ;;
esac

case "$ARCH_RAW" in
  arm64|aarch64) ARCH_NAME="arm64" ;;
  x86_64|amd64)  ARCH_NAME="x64" ;;
  *)             fail "Architecture CPU non prise en charge : $ARCH_RAW" ;;
esac

say ""
say "monomory — installation automatique (${OS_NAME}/${ARCH_NAME} · mode ${INSTALL_MODE})"

NODE_BIN=""
NPM_BIN=""

if [ "${MONOMORY_FORCE_PORTABLE_NODE:-0}" != "1" ]; then
  SYS_NODE="$(command -v node 2>/dev/null || true)"
  SYS_NPM="$(command -v npm 2>/dev/null || true)"
  if [ -n "$SYS_NODE" ] && [ -n "$SYS_NPM" ] && node_meets_min "$SYS_NODE"; then
    NODE_BIN="$SYS_NODE"
    NPM_BIN="$SYS_NPM"
    say "  [1/3] Node.js détecté ($("$NODE_BIN" -v))"
  fi
fi

if [ -z "$NODE_BIN" ]; then
  PORTABLE_NODE="$INSTALL_ROOT/runtime/bin/node"
  PORTABLE_NPM="$INSTALL_ROOT/runtime/bin/npm"
  if [ -x "$PORTABLE_NODE" ] && [ -x "$PORTABLE_NPM" ] && node_meets_min "$PORTABLE_NODE"; then
    NODE_BIN="$PORTABLE_NODE"
    NPM_BIN="$PORTABLE_NPM"
    say "  [1/3] Runtime Node.js portable prêt ($("$NODE_BIN" -v))"
  else
    say "  [1/3] Téléchargement du runtime Node.js ${NODE_VERSION} portable (sans droit admin)..."
    TMP_DIR="$(mktemp -d)"
    ARCHIVE="node-${NODE_VERSION}-${OS_NAME}-${ARCH_NAME}.tar.gz"
    BASE_URL="https://nodejs.org/dist/${NODE_VERSION}"
    curl -fsSL "${BASE_URL}/${ARCHIVE}" -o "${TMP_DIR}/${ARCHIVE}"
    curl -fsSL "${BASE_URL}/SHASUMS256.txt" -o "${TMP_DIR}/SHASUMS256.txt"
    EXPECTED_SHA="$(awk -v f="$ARCHIVE" '$2 == f {print $1}' "${TMP_DIR}/SHASUMS256.txt")"
    [ -n "$EXPECTED_SHA" ] || fail "Empreinte SHA-256 introuvable pour ${ARCHIVE}."
    verify_sha256 "${TMP_DIR}/${ARCHIVE}" "$EXPECTED_SHA"

    mkdir -p "$INSTALL_ROOT"
    rm -rf "$INSTALL_ROOT/runtime"
    mkdir -p "$INSTALL_ROOT/runtime"
    tar -xzf "${TMP_DIR}/${ARCHIVE}" -C "$INSTALL_ROOT/runtime" --strip-components=1
    NODE_BIN="$PORTABLE_NODE"
    NPM_BIN="$PORTABLE_NPM"
    node_meets_min "$NODE_BIN" || fail "Le runtime Node.js extrait est invalide."
  fi
fi

say "  [2/3] Installation de monomory@${MONOMORY_VERSION}..."
APP_DIR="$INSTALL_ROOT/app"
mkdir -p "$APP_DIR" "$BIN_DIR"
if [ ! -f "$APP_DIR/package.json" ]; then
  printf '{"name":"monomory-local-install","private":true}\n' > "$APP_DIR/package.json"
fi

PATH="$(dirname "$NODE_BIN"):$PATH" "$NPM_BIN" install \
  --prefix "$APP_DIR" \
  --omit=dev \
  --no-audit \
  --no-fund \
  --loglevel=error \
  "monomory@${MONOMORY_VERSION}"

CLI_ENTRY="$APP_DIR/node_modules/monomory/dist/cli/monomory.mjs"
[ -f "$CLI_ENTRY" ] || fail "Installation incomplète : $CLI_ENTRY introuvable."

SHIM_PATH="$BIN_DIR/monomory"
cat > "$SHIM_PATH" <<EOF
#!/bin/sh
exec "${NODE_BIN}" --disable-warning=ExperimentalWarning "${CLI_ENTRY}" "\$@"
EOF
chmod +x "$SHIM_PATH"

# Ajouter ~/.local/bin au PATH utilisateur de façon idempotente
case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    PATH_LINE="export PATH=\"${BIN_DIR}:\$PATH\""
    UPDATED_RC=0
    for rc in "$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.profile"; do
      if [ -f "$rc" ]; then
        if ! grep -F "$BIN_DIR" "$rc" >/dev/null 2>&1; then
          printf '\n# monomory CLI\n%s\n' "$PATH_LINE" >> "$rc"
        fi
        UPDATED_RC=1
      fi
    done
    if [ "$UPDATED_RC" -eq 0 ]; then
      case "${SHELL:-}" in
        *zsh)  TARGET_RC="$HOME/.zshrc" ;;
        *bash) TARGET_RC="$HOME/.bashrc" ;;
        *)     TARGET_RC="$HOME/.profile" ;;
      esac
      printf '# monomory CLI\n%s\n' "$PATH_LINE" >> "$TARGET_RC"
    fi
    ;;
esac

if [ "$INSTALL_MODE" = "docker" ]; then
  say "  [3/3] Génération et démarrage du kit Docker (${DOCKER_DIR})..."
  if [ "${MONOMORY_NO_LAUNCH:-0}" != "1" ]; then
    if [ "$NO_OPEN" = "1" ]; then
      "$SHIM_PATH" docker-init --dir "$DOCKER_DIR" --port "$PORT" --up --no-open
    else
      "$SHIM_PATH" docker-init --dir "$DOCKER_DIR" --port "$PORT" --up
    fi
  else
    "$SHIM_PATH" docker-init --dir "$DOCKER_DIR" --port "$PORT"
  fi
  say ""
  say "✓ Kit Docker monomory prêt → ${APP_URL} (dossier : ${DOCKER_DIR})"
  say "  Pont MCP pour vos conteneurs : ${DOCKER_DIR}/monomory-mcp-bridge.mjs"
  say ""
  exit 0
fi

say "  [3/3] Démarrage local de monomory et connexion des outils IA..."
if [ "${MONOMORY_NO_LAUNCH:-0}" != "1" ]; then
  if ! curl -sf "${APP_URL}/api/health" >/dev/null 2>&1; then
    MONOMORY_NO_AUTOSTART="$NO_AUTOSTART" \
    MONOMORY_NO_AUTO_SETUP="$NO_AUTO_SETUP" \
      nohup "$SHIM_PATH" app --port "$PORT" --no-open > "$INSTALL_ROOT/server.log" 2>&1 </dev/null &
    i=0
    while [ "$i" -lt 40 ]; do
      if curl -sf "${APP_URL}/api/health" >/dev/null 2>&1; then
        break
      fi
      sleep 0.25
      i=$((i + 1))
    done
  fi

  if [ "$NO_OPEN" != "1" ] && [ -z "${CI:-}" ] && [ -z "${SSH_CONNECTION:-}" ]; then
    if [ "$OS_NAME" = "darwin" ] && command -v open >/dev/null 2>&1; then
      open "$APP_URL" >/dev/null 2>&1 || true
    elif [ "$OS_NAME" = "linux" ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$APP_URL" >/dev/null 2>&1 || true
    fi
  fi
fi

say ""
say "✓ monomory est installé et prêt → ${APP_URL}"
say "  Commande disponible : monomory (ex. monomory doctor, monomory setup)"
say ""
