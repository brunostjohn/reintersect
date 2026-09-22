#!/usr/bin/env bash
set -euo pipefail

MANIFEST_PATH=/etc/reintersect/image.json
WORKSPACE_DIR=/reintersect/sandbox
STATE_DIR="$WORKSPACE_DIR/.reintersect"
ATTACHMENT_DIR="$WORKSPACE_DIR/.reintersect-attachments"
ATTACHMENT_MOUNT_DIR=/mnt/reintersect-attachments
RUNTIME_DIR=/opt/reintersect/runtime
SCREENSHOT_OUTPUT_DIR=/tmp/reintersect-verify-screenshot
SCREENSHOT_SPEC=/tmp/reintersect-verify-screenshot-spec.json
PILLOW_SCREENSHOT=/tmp/reintersect-verify-pillow.png

json_mode=0
soft_mdns=0
no_network=0
failures=0

for argument in "$@"; do
  case "$argument" in
    --json) json_mode=1 ;;
    --soft-mdns) soft_mdns=1 ;;
    --no-network) no_network=1 ;;
    *)
      printf 'verify: unknown flag %s\n' "$argument" >&2
      exit 2
      ;;
  esac
done

log() {
  if [ "$json_mode" -eq 1 ]; then
    printf '%s\n' "$1" >&2
  else
    printf '%s\n' "$1"
  fi
}

record() {
  if [ "$2" -eq 0 ]; then
    log "ok $1"
  else
    log "FAIL $1"
    failures=$((failures + 1))
  fi
}

check() {
  name="$1"
  shift
  if "$@" >/dev/null 2>&1; then record "$name" 0; else record "$name" 1; fi
}

detect_version() {
  "$@" 2>&1 | grep -oE '[0-9]+(\.[0-9]+)+' | head -n1
}

imagemagick_version_output() {
  if command -v magick >/dev/null 2>&1; then magick --version; else convert --version; fi
}

pillow_version_output() {
  python3 -c 'import PIL; print(PIL.__version__)'
}

tool_matches() {
  key="$1"
  shift
  expected="$(jq -r --arg key "$key" '.tools[$key]' "$MANIFEST_PATH")"
  expected="${expected%.x}"
  detected="$(detect_version "$@")"
  if [ -z "$detected" ]; then return 1; fi
  if [ "$detected" = "$expected" ]; then return 0; fi
  case "$detected" in "$expected".*) return 0 ;; esac
  return 1
}

no_vercel_references() {
  hits="$(grep -rI /vercel /etc/environment /etc/profile.d /reintersect/.local/bin 2>/dev/null || true)"
  [ -z "$hits" ]
}

state_directory_writable() {
  probe="$STATE_DIR/.verify-write"
  printf 'probe\n' >"$probe"
  rm -f "$probe"
}

state_directories_baked() {
  for directory in "$STATE_DIR" "$STATE_DIR/commands" "$STATE_DIR/toolchains" \
    "$WORKSPACE_DIR/repositories"; do
    [ "$(stat -c '%F %U' "$directory" 2>/dev/null)" = "directory reintersect" ] || return 1
  done
}

attachment_directory_baked() {
  [ "$(stat -c '%F %a %U' "$ATTACHMENT_DIR" 2>/dev/null)" = "directory 700 reintersect" ]
}

attachment_mount_directory_baked() {
  [ "$(stat -c '%F %a %U' "$ATTACHMENT_MOUNT_DIR" 2>/dev/null)" = "directory 755 root" ]
}

attachment_config_baked() {
  printf '%s\n' \
    '[profile reintersect-attachments]' \
    "credential_process = /bin/cat $ATTACHMENT_DIR/credentials.json" \
    'region = auto' | cmp -s - "$ATTACHMENT_DIR/config"
}

runtime_scripts_parse() {
  node --check "$RUNTIME_DIR/command-runner.mjs" &&
    node --check "$RUNTIME_DIR/command-input.mjs" &&
    node --check "$RUNTIME_DIR/screenshot-runner.mjs" &&
    bash -n "$RUNTIME_DIR/list-files.sh" &&
    bash -n "$RUNTIME_DIR/search-files.sh" &&
    bash -n "$RUNTIME_DIR/similar-paths.sh" &&
    python3 -c 'import ast,sys; ast.parse(open(sys.argv[1]).read())' "$RUNTIME_DIR/cache-runtime.py"
}

preview_caddyfile_validates() {
  REINTERSECT_PREVIEW_SECRET=dummy /opt/reintersect/bin/caddy validate \
    --config "$RUNTIME_DIR/preview.Caddyfile" --adapter caddyfile
}

screenshot_runner_captures() {
  rm -rf "$SCREENSHOT_OUTPUT_DIR"
  mkdir -p "$SCREENSHOT_OUTPUT_DIR"
  jq -n \
    --arg target 'data:text/html,<h1>ok</h1>' \
    --arg outputDir "$SCREENSHOT_OUTPUT_DIR" \
    --arg packagePath "$(jq -r '.playwright.packagePath' "$MANIFEST_PATH")" \
    --argjson launchArgs "$(jq -c '.playwright.launchArgs' "$MANIFEST_PATH")" \
    '{
      target: $target,
      viewport: { width: 1280, height: 800 },
      colorScheme: "light",
      fullPage: false,
      deviceScaleFactor: 1,
      timeoutMs: 30000,
      outputDir: $outputDir,
      launchArgs: $launchArgs,
      packagePath: $packagePath,
      steps: [{ screenshot: { name: "final", path: ($outputDir + "/01-final.png") } }]
    }' >"$SCREENSHOT_SPEC"
  node "$RUNTIME_DIR/screenshot-runner.mjs" "$SCREENSHOT_SPEC" || return 1
  captured="$SCREENSHOT_OUTPUT_DIR/result.json"
  [ "$(jq -r '.files | length' "$captured")" = "1" ] || return 1
  [ "$(jq -r '.error // "none"' "$captured")" = "none" ] || return 1
  is_png "$(jq -r '.files[0].path' "$captured")"
}

banner_is_login_shell_only() {
  test -f /etc/motd || return 1
  [ "$(sh -lc 'echo x')" = "x" ]
}

is_png() {
  head -c 8 "$1" | od -An -tx1 | tr -d ' \n' | grep -qi '^89504e470d0a1a0a$'
}

pillow_renders_truetype_text() {
  rm -f "$PILLOW_SCREENSHOT"
  python3 - "$PILLOW_SCREENSHOT" <<'PYTHON'
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

font_file = subprocess.run(
    ["fc-match", "-f", "%{file}", "Inter"], capture_output=True, check=True, text=True
).stdout.strip()
image = Image.new("RGB", (360, 96), "white")
ImageDraw.Draw(image).text(
    (12, 28), "Reintersect", fill="black", font=ImageFont.truetype(font_file, 32)
)
image.save(sys.argv[1])
PYTHON
  is_png "$PILLOW_SCREENSHOT"
}

boot_reports_status() {
  output="$(/opt/reintersect/boot.sh)"
  printf '%s\n' "$output" |
    grep -qE '^reintersect-boot image=[^ ]+ dbus=[01] avahi=[01] docker=[01] immutable=[01]$'
}

runtime_is_immutable() {
  attribute="$(lsattr -d /opt/reintersect 2>/dev/null | awk '{ print $1 }')"
  case "$attribute" in
    *i*) ;;
    *) return 2 ;;
  esac
  if sudo -n rm -f /opt/reintersect/runtime/command-runner.mjs >/dev/null 2>&1; then return 1; fi
  test -f /opt/reintersect/runtime/command-runner.mjs
}

mdns_publishes_and_resolves() {
  avahi-publish-address -R reintersect-verify.local 127.0.0.2 >/dev/null 2>&1 &
  publisher=$!
  resolved=1
  for _ in 1 2 3 4 5; do
    if avahi-resolve-host-name -4 reintersect-verify.local 2>/dev/null | grep -q 127.0.0.2; then
      resolved=0
      break
    fi
    sleep 1
  done
  kill "$publisher" >/dev/null 2>&1 || true
  wait "$publisher" 2>/dev/null || true
  return "$resolved"
}

user_in_docker_group() {
  id -nG | tr ' ' '\n' | grep -qx docker
}

unix_socket_roundtrip() {
  VERIFY_STATE_DIR="$STATE_DIR" node --input-type=module -e 'import net from "node:net";import {rm} from "node:fs/promises";const path=`${process.env.VERIFY_STATE_DIR}/verify.sock`;await rm(path,{force:true});const server=net.createServer((socket)=>socket.end("pong"));await new Promise((resolve)=>server.listen(path,resolve));const response=await new Promise((resolve,reject)=>{const client=net.connect(path);const chunks=[];client.on("data",(chunk)=>chunks.push(chunk));client.on("end",()=>resolve(Buffer.concat(chunks).toString()));client.on("error",reject);});server.close();await rm(path,{force:true});if(response!=="pong")process.exit(1);'
}

check identity-user test "$(whoami)" = reintersect
check identity-vercel-absent test '!' -e /vercel
check identity-vercel-references no_vercel_references
check identity-sudo sudo -n true
check identity-docker-group user_in_docker_group
check identity-state-writable state_directory_writable
check identity-state-directories state_directories_baked
check attachments-credential-directory attachment_directory_baked
check attachments-mount-directory attachment_mount_directory_baked
check attachments-config attachment_config_baked
check env-reintersect test "${REINTERSECT:-}" = 1
check env-reintersect-sandbox test "${REINTERSECT_SANDBOX:-}" = 1

check tool-node tool_matches node node --version
check tool-pnpm tool_matches pnpm pnpm --version
check tool-bun tool_matches bun bun --version
check tool-uv tool_matches uv uv --version
check tool-python tool_matches python python3 --version
check tool-rg tool_matches rg rg --version
check tool-gh tool_matches gh gh --version
check tool-jq tool_matches jq jq --version
check tool-tmux tool_matches tmux tmux -V
check tool-git-lfs tool_matches git-lfs git-lfs version
check tool-imagemagick tool_matches imagemagick imagemagick_version_output
check tool-ffmpeg tool_matches ffmpeg ffmpeg -version
check tool-pillow tool_matches pillow pillow_version_output
check tool-caddy tool_matches caddy /opt/reintersect/bin/caddy version
check tool-mount-s3 tool_matches mount-s3 mount-s3 --version
check tool-fd fd --version
check tool-bat bat --version
check tool-shellcheck shellcheck --version
check tool-yq /opt/reintersect/bin/yq --version
check tool-htop htop --version
check tool-strace strace -V

check fonts-pillow-truetype pillow_renders_truetype_text
check banner banner_is_login_shell_only
check runtime-scripts runtime_scripts_parse
check runtime-caddyfile preview_caddyfile_validates
check runtime-screenshot screenshot_runner_captures

check boot-reports boot_reports_status
immutable_result=0
runtime_is_immutable || immutable_result=$?
if [ "$immutable_result" -eq 0 ]; then
  record runtime-immutable 0
elif [ "$immutable_result" -eq 2 ]; then
  log "warn runtime-immutable"
else
  record runtime-immutable 1
fi
check docker-info docker info
if [ "$no_network" -eq 0 ]; then
  check docker-hello-world docker run --rm hello-world
fi

if mdns_publishes_and_resolves >/dev/null 2>&1; then
  record mdns 0
elif [ "$soft_mdns" -eq 1 ]; then
  log "warn mdns"
else
  record mdns 1
fi

check unix-socket unix_socket_roundtrip

if [ "$failures" -gt 0 ]; then
  log "verify: $failures check(s) failed"
  exit 1
fi

if [ "$json_mode" -eq 1 ]; then
  cat "$MANIFEST_PATH"
fi
