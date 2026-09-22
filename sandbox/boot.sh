#!/usr/bin/env bash
set -euo pipefail

MANIFEST_PATH="${REINTERSECT_IMAGE_MANIFEST:-/etc/reintersect/image.json}"

IMMUTABLE_TARGETS=(
  /opt/reintersect
  /etc/reintersect
  /etc/motd
  /etc/profile.d/99-reintersect-banner.sh
)

image_hash="unknown"
dbus_state=0
avahi_state=0
docker_state=0
immutable_state=0

report() {
  printf 'reintersect-boot image=%s dbus=%s avahi=%s docker=%s immutable=%s\n' \
    "$image_hash" "$dbus_state" "$avahi_state" "$docker_state" "$immutable_state"
  exit 0
}
trap report EXIT

runtime_lock_applies() {
  [ ! -e /.dockerenv ]
}

immutable_targets_locked() {
  for target in "${IMMUTABLE_TARGETS[@]}"; do
    [ -e "$target" ] || return 1
    case "$(lsattr -d -- "$target" 2>/dev/null | awk '{ print $1 }')" in
      *i*) ;;
      *) return 1 ;;
    esac
  done
}

reap_stale_pid_file() {
  pid_file="$1"
  if [ ! -f "$pid_file" ]; then return 0; fi
  pid="$(cat "$pid_file" 2>/dev/null || true)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then return 0; fi
  sudo -n rm -f "$pid_file" >/dev/null 2>&1 || true
}

system_bus_answers() {
  dbus-send --system --print-reply --dest=org.freedesktop.DBus \
    /org/freedesktop/DBus org.freedesktop.DBus.GetId >/dev/null 2>&1
}

if [ -r "$MANIFEST_PATH" ]; then
  image_hash="$(jq -r '.manifestHash // "unknown"' "$MANIFEST_PATH" 2>/dev/null || printf 'unknown')"
fi

if system_bus_answers; then
  dbus_state=1
else
  reap_stale_pid_file /run/dbus/pid
  sudo -n install -d -m 755 /run/dbus >/dev/null 2>&1 || true
  sudo -n dbus-daemon --system --fork >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5; do
    if system_bus_answers; then
      dbus_state=1
      break
    fi
    sleep 0.2
  done
fi

if pgrep -x avahi-daemon >/dev/null 2>&1; then
  avahi_state=1
else
  reap_stale_pid_file /run/avahi-daemon/pid
  sudo -n avahi-daemon --daemonize >/dev/null 2>&1 || true
  if pgrep -x avahi-daemon >/dev/null 2>&1; then avahi_state=1; fi
fi

if sudo -n docker info >/dev/null 2>&1; then
  docker_state=1
else
  reap_stale_pid_file /var/run/docker.pid
  sudo -n install -d -m 1777 /run/lock >/dev/null 2>&1 || true
  sudo -n flock --close --exclusive /run/lock/reintersect-docker.lock sh -ec '
if ! docker info >/dev/null 2>&1; then
nohup dockerd >/var/log/reintersect-dockerd.log 2>&1 </dev/null &
for attempt in $(seq 1 30); do
docker info >/dev/null 2>&1 && break
sleep 1
done
fi
docker info >/dev/null
' >/dev/null 2>&1 || true
  if sudo -n docker info >/dev/null 2>&1; then docker_state=1; fi
fi

if runtime_lock_applies; then
  sudo -n chattr -R +i "${IMMUTABLE_TARGETS[@]}" >/dev/null 2>&1 || true
  if immutable_targets_locked; then immutable_state=1; fi
fi
