#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────
# Nodara · reparar la conexión con la base de datos
#
# Para cuando el login dice "El servidor no puede conectarse a la base de datos".
#
#   sudo bash /opt/nodara/deploy/reparar-base.sh
#   curl -fsSL https://raw.githubusercontent.com/celizagustin98-ux/SysPanelWiki/main/deploy/reparar-base.sh -o /tmp/reparar-base.sh && sudo bash /tmp/reparar-base.sh
#
# Revisa, en orden: espacio en disco → PostgreSQL encendido → usuario/clave de .env
# → que exista la base. Arregla lo que pueda (encender PostgreSQL, alinear la clave
# del usuario de la base con la de .env) y reinicia Nodara. No borra datos.
# ─────────────────────────────────────────────────────────────────────────
set -uo pipefail

APP_DIR="${APP_DIR:-}"
if [[ -z "$APP_DIR" ]]; then
  APP_DIR=/opt/nodara
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    d="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
    [[ -f "$d/package.json" && -f "$d/scripts/serve.mjs" ]] && APP_DIR="$d"
  fi
fi

verde() { printf '\033[1;32m%s\033[0m\n' "$*"; }
amarillo() { printf '\033[1;33m%s\033[0m\n' "$*"; }
rojo() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; }
paso() { printf '\n\033[1;36m▸ %s\033[0m\n' "$*"; }

[[ $EUID -eq 0 ]] || { rojo "Corrélo con sudo: sudo bash $0"; exit 1; }

# ── Servicio y variables de entorno (igual que actualizar.sh)
SERVICIO="${SERVICE_NAME:-}"
if [[ -z "$SERVICIO" ]]; then
  for u in $(systemctl list-units --type=service --all --no-legend 2>/dev/null | awk '{print $1}' | sed 's/^●//'); do
    if [[ "$(systemctl show -p WorkingDirectory --value "$u" 2>/dev/null)" == "$APP_DIR" ]]; then SERVICIO="${u%.service}"; break; fi
  done
fi
if [[ -z "$SERVICIO" ]]; then
  for u in nodara syswiki; do systemctl cat "$u" >/dev/null 2>&1 && { SERVICIO="$u"; break; }; done
fi

set -a
[[ -f "$APP_DIR/.env" ]] && . "$APP_DIR/.env"
if [[ -n "$SERVICIO" ]]; then
  for f in $(systemctl show -p EnvironmentFiles --value "$SERVICIO" 2>/dev/null | grep -o '/[^ ]*' || true); do
    [[ -r "$f" ]] && . "$f"
  done
fi
set +a

verde "Nodara · revisión de la base de datos"
echo "  Carpeta:  $APP_DIR"
echo "  Servicio: ${SERVICIO:-no encontrado}"
[[ -n "${DATABASE_URL:-}" ]] || { rojo "No encuentro DATABASE_URL en $APP_DIR/.env ni en el servicio."; exit 1; }

# Partes de DATABASE_URL (con node para respetar caracteres codificados)
leer_url() {
  node -e 'const u=new URL(process.argv[1]);const d=decodeURIComponent;
    console.log([d(u.username),d(u.password),u.hostname,u.port||"5432",d(u.pathname.slice(1))].join("\n"))' "$DATABASE_URL"
}
mapfile -t PARTES < <(leer_url) || true
DB_USER="${PARTES[0]:-}"; DB_PASS="${PARTES[1]:-}"; DB_HOST="${PARTES[2]:-}"; DB_PORT="${PARTES[3]:-5432}"; DB_NAME="${PARTES[4]:-}"
[[ -n "$DB_USER" && -n "$DB_NAME" ]] || { rojo "DATABASE_URL no tiene el formato postgresql://usuario:clave@host:puerto/base"; exit 1; }
echo "  Base:     $DB_NAME en $DB_HOST:$DB_PORT (usuario $DB_USER)"

LOCAL=false
[[ "$DB_HOST" == "127.0.0.1" || "$DB_HOST" == "localhost" || "$DB_HOST" == "::1" ]] && LOCAL=true

probar() { psql "$DATABASE_URL" -tAc "select 1" 2>&1; }

# ── 1. Disco
paso "Espacio en disco"
lleno=false
while read -r uso punto; do
  n="${uso%\%}"
  if (( n >= 95 )); then rojo "  $punto está al $uso: PostgreSQL deja de funcionar con el disco lleno."; lleno=true
  else echo "  $punto: $uso usado"; fi
done < <(df -P / /var/lib/postgresql /var/backups 2>/dev/null | awk 'NR>1{print $5, $6}' | sort -u)
if $lleno; then
  amarillo "  Los respaldos viejos están en /var/backups/nodara (ls -lh /var/backups/nodara)."
  amarillo "  Liberá espacio y volvé a correr este script."
fi

# ── 2. PostgreSQL encendido
if $LOCAL; then
  paso "PostgreSQL"
  if ! command -v psql >/dev/null 2>&1; then
    amarillo "  Falta psql: instalando postgresql-client…"
    apt-get install -y -qq postgresql-client >/dev/null 2>&1 || true
  fi
  if pg_isready -h "$DB_HOST" -p "$DB_PORT" -q 2>/dev/null; then
    echo "  Encendido y aceptando conexiones en el puerto $DB_PORT."
  else
    amarillo "  No responde en el puerto $DB_PORT: lo enciendo."
    systemctl enable postgresql >/dev/null 2>&1 || true
    systemctl start postgresql 2>/dev/null || true
    for c in $(systemctl list-units --type=service --all --no-legend 'postgresql@*' 2>/dev/null | awk '{print $1}' | sed 's/^●//'); do
      systemctl start "$c" 2>/dev/null || true
    done
    for _ in 1 2 3 4 5 6 7 8 9 10; do pg_isready -h "$DB_HOST" -p "$DB_PORT" -q 2>/dev/null && break; sleep 1; done
    if pg_isready -h "$DB_HOST" -p "$DB_PORT" -q 2>/dev/null; then
      verde "  Encendido."
    else
      rojo "  PostgreSQL no arranca. Últimas líneas del registro:"
      journalctl -u 'postgresql*' -n 25 --no-pager 2>/dev/null | sed 's/^/    /'
      PUERTOS="$(sudo -u postgres psql -tAc 'show port' 2>/dev/null | tr -d ' ')"
      [[ -n "$PUERTOS" && "$PUERTOS" != "$DB_PORT" ]] && \
        amarillo "  Ojo: PostgreSQL escucha en el puerto $PUERTOS y .env dice $DB_PORT. Corregí DATABASE_URL en $APP_DIR/.env."
      exit 1
    fi
  fi
fi

# ── 3. Usuario y clave
paso "Conexión con los datos de .env"
salida="$(probar)"
if [[ "$salida" == "1" ]]; then
  verde "  Conecta bien."
elif $LOCAL && grep -qiE "password authentication failed|authentification par mot de passe|no password supplied|role .* does not exist" <<<"$salida"; then
  amarillo "  La clave de .env no coincide con la del usuario '$DB_USER' de PostgreSQL: la alineo."
  # La clave va como variable de psql (nunca en la línea de comandos ni en el historial).
  if sudo -u postgres psql -q -v ON_ERROR_STOP=1 -v u="$DB_USER" -v pw="$DB_PASS" <<'SQL'
select format('create role %I login', :'u') where not exists (select 1 from pg_roles where rolname = :'u') \gexec
select format('alter role %I with login password %L', :'u', :'pw') \gexec
SQL
  then
    verde "  Clave actualizada."
  else
    rojo "  No pude cambiar la clave (¿PostgreSQL de otro servidor?)."; exit 1
  fi
  salida="$(probar)"
fi

if [[ "$salida" != "1" ]] && grep -qi "database .* does not exist" <<<"$salida"; then
  if $LOCAL; then
    rojo "  La base '$DB_NAME' no existe en este PostgreSQL."
    echo "  Bases que sí hay:"
    sudo -u postgres psql -tAc "select '    ' || datname from pg_database where not datistemplate" 2>/dev/null
    amarillo "  Si una de esas es la de Nodara, corregí el nombre en DATABASE_URL ($APP_DIR/.env)."
    amarillo "  Si no hay ninguna, restaurá un respaldo de /var/backups/nodara."
  else
    rojo "  La base '$DB_NAME' no existe en $DB_HOST."
  fi
  exit 1
fi

if [[ "$salida" != "1" ]]; then
  rojo "  Sigue sin conectar. Error de PostgreSQL:"
  echo "$salida" | sed 's/^/    /'
  exit 1
fi

# ── 4. Migraciones pendientes (por si una actualización quedó a medias) y reinicio
if [[ -f "$APP_DIR/scripts/init-db.mjs" ]]; then
  paso "Migraciones"
  DUENO="$(stat -c %U "$APP_DIR")"
  sudo -H -u "$DUENO" env DATABASE_URL="$DATABASE_URL" DATABASE_SSL="${DATABASE_SSL:-false}" \
    node "$APP_DIR/scripts/init-db.mjs" >/dev/null 2>&1 && echo "  Al día." \
    || amarillo "  No se pudieron aplicar: corré sudo bash $APP_DIR/scripts/actualizar.sh"
fi

if [[ -n "$SERVICIO" ]]; then
  paso "Reiniciando $SERVICIO"
  systemctl restart "$SERVICIO"
  puerto="${PORT:-3090}"
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    curl -fsS "http://127.0.0.1:$puerto/api/system/health" >/dev/null 2>&1 && break; sleep 1
  done
  if curl -fsS "http://127.0.0.1:$puerto/api/system/health" >/dev/null 2>&1; then
    verde "  Listo: Nodara está en línea en el puerto $puerto. Probá entrar de nuevo."
  else
    amarillo "  Revisá: systemctl status $SERVICIO  /  journalctl -u $SERVICIO -n 50"
  fi
else
  verde "Base de datos OK. Reiniciá Nodara para que tome la conexión."
fi
