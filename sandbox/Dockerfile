# syntax=docker/dockerfile:1

ARG SANDBOX_BASE_IMAGE=universal

FROM ubuntu:26.04@sha256:da6fc2be547864451aa253836dd926da33623312df4a9a243e35dc877c378a78 AS ubuntu-base

ENV LANG=C.UTF-8

ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y --no-install-recommends ca-certificates sudo && \
    rm -rf /var/lib/apt/lists/*

RUN printf '%s\n' \
      'Defaults always_set_home' \
      'Defaults !env_reset' \
      'Defaults !fqdn' \
      'ubuntu ALL=(ALL) NOPASSWD:ALL' \
      > /etc/sudoers.d/sandbox && \
    chmod 0440 /etc/sudoers.d/sandbox && \
    install -d -o ubuntu -g ubuntu /vercel && \
    usermod --home /vercel ubuntu && \
    chown -R ubuntu:ubuntu /vercel

ENV HOME=/vercel
USER ubuntu
WORKDIR /vercel

FROM ubuntu-base AS upstream-node
USER root
ENV HOME=/root

ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl libarchive-tools && \
    rm -rf /var/lib/apt/lists/*

ARG NODE_MAJOR=24
RUN tarball="$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt" \
      | grep -oE 'node-v[0-9]+\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz' | head -n1)" && \
    mkdir -p /opt/node && \
    curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/${tarball}" \
      | bsdtar -xJ --strip-components=1 -C /opt/node && \
    rm -f /opt/node/CHANGELOG.md /opt/node/LICENSE /opt/node/README.md

FROM ubuntu-base AS universal
USER root
ENV HOME=/root

ARG DEBIAN_FRONTEND=noninteractive
ARG PYTHON_VERSION=3.14

RUN apt-get update && \
    apt-get install -y --no-install-recommends curl && \
    install -d -m 0755 /etc/apt/keyrings && \
    curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
      -o /etc/apt/keyrings/githubcli-archive-keyring.gpg && \
    chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg && \
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
      > /etc/apt/sources.list.d/github-cli.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends \
      bzip2 \
      dnsutils \
      file \
      fzf \
      gh \
      git \
      git-lfs \
      gnupg \
      iproute2 \
      iputils-ping \
      jq \
      less \
      libatomic1 \
      lsof \
      nano \
      netcat-openbsd \
      openssl \
      procps \
      python-is-python3 \
      "python${PYTHON_VERSION}" \
      "python${PYTHON_VERSION}-venv" \
      python3-pip \
      ripgrep \
      rsync \
      sqlite3 \
      sudo \
      tmux \
      tree \
      unzip \
      vim \
      wget \
      xz-utils \
      zip && \
    rm -f /usr/lib/python3*/EXTERNALLY-MANAGED && \
    rm -rf /var/lib/apt/lists/* && \
    pip install uv && \
    rm -rf /root/.cache/pip && \
    git lfs install --system

COPY --from=upstream-node /opt/node /usr/local

RUN npm install -g pnpm@11 && \
    npm cache clean --force

# Bun.
COPY --from=oven/bun:latest /usr/local/bin/bun /usr/local/bin/
RUN ln -s bun /usr/local/bin/bunx

# Coding agents.
RUN npm install -g \
      opencode-ai \
      @anthropic-ai/claude-code \
      @openai/codex && \
    npm install -g --ignore-scripts @earendil-works/pi-coding-agent && \
    npm cache clean --force

ENV HOME=/vercel
USER ubuntu
WORKDIR /vercel

RUN mkdir -p ~/.global/npm ~/.global/pnpm && \
    npm config set prefix ~/.global/npm && \
    pnpm config set global-dir ~/.global/pnpm && \
    pnpm config set global-bin-dir ~/.global/pnpm/bin

ENV PATH="/vercel/.local/bin:/vercel/.global/pnpm/bin:/vercel/.global/npm/bin:${PATH}"

FROM ${SANDBOX_BASE_IMAGE}

ARG DEBIAN_FRONTEND=noninteractive
ARG PLAYWRIGHT_VERSION=1.57.0
ARG CDP_VERSION=0.34.0
ARG DEVTOOLS_PROTOCOL_VERSION=0.0.1702366
ARG ES_MODULE_LEXER_VERSION=3.0.2
ARG MOUNT_S3_VERSION=1.24.0
ARG MOUNT_S3_SHA256=410e9e1cf25d45d0b26cb19fa53475ba22f179ae46b636d0345a3cd08a4d4a3b
ARG YQ_VERSION=4.53.6
ARG YQ_SHA256=c5f056448f973ae7d39b5401949648a78f2dc1947d6a8eb65be60d5c504b9385

USER root

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

apt-get update
apt-get install -y --no-install-recommends \
  avahi-daemon \
  avahi-utils \
  bat \
  ca-certificates \
  curl \
  dbus \
  docker-compose-v2 \
  docker.io \
  e2fsprogs \
  fd-find \
  ffmpeg \
  fontconfig \
  fonts-dejavu-core \
  fonts-liberation2 \
  fonts-noto-color-emoji \
  fonts-noto-core \
  gh \
  git-lfs \
  gnupg \
  htop \
  imagemagick \
  jq \
  libnss-mdns \
  ripgrep \
  shellcheck \
  strace \
  tmux \
  util-linux \
  xz-utils

if apt-cache show fonts-inter >/dev/null 2>&1; then
  apt-get install -y --no-install-recommends fonts-inter
else
  apt-get install -y --no-install-recommends unzip
fi

usermod -aG docker ubuntu

ln -sf /usr/bin/fdfind /usr/local/bin/fd
ln -sf /usr/bin/batcat /usr/local/bin/bat
fd --version
bat --version
command -v chattr
command -v lsattr

apt-get clean
rm -rf /var/lib/apt/lists/*
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

if ! grep -qE '^hosts:.*mdns4_minimal' /etc/nsswitch.conf; then
  sed -i -E 's/^(hosts:[[:space:]]*)(.*)$/\1mdns4_minimal [NOTFOUND=return] \2 mdns4/' /etc/nsswitch.conf
fi

sed -i -E 's/^rlimit-nproc=.*/#rlimit-nproc=/' /etc/avahi/avahi-daemon.conf
sed -i -E 's/^#?enable-dbus=.*/enable-dbus=yes/' /etc/avahi/avahi-daemon.conf

install -d -m 755 /run/dbus /var/run/avahi-daemon

grep -E '^hosts:' /etc/nsswitch.conf
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

INTER_RELEASE="v4.1"
INTER_ARCHIVE_SHA256="9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e"

if ! dpkg-query --show fonts-inter >/dev/null 2>&1; then
  archive="/tmp/inter.zip"
  curl --fail --silent --show-error --location \
    "https://github.com/rsms/inter/releases/download/${INTER_RELEASE}/Inter-${INTER_RELEASE#v}.zip" \
    --output "$archive"
  printf '%s  %s\n' "$INTER_ARCHIVE_SHA256" "$archive" | sha256sum --check --status
  rm -rf /tmp/inter
  unzip -q "$archive" -d /tmp/inter
  install -d -m 755 /usr/local/share/fonts/inter
  install -m 644 \
    /tmp/inter/InterVariable.ttf \
    /tmp/inter/InterVariable-Italic.ttf \
    /tmp/inter/extras/ttf/Inter-Regular.ttf \
    /tmp/inter/extras/ttf/Inter-Italic.ttf \
    /tmp/inter/extras/ttf/Inter-Medium.ttf \
    /tmp/inter/extras/ttf/Inter-SemiBold.ttf \
    /tmp/inter/extras/ttf/Inter-Bold.ttf \
    /tmp/inter/extras/ttf/Inter-BoldItalic.ttf \
    /usr/local/share/fonts/inter/
  rm -rf "$archive" /tmp/inter
fi

fc-cache -f
fc-list : family | tr ',' '\n' | sort -u | grep -iE '^(dejavu sans|noto sans|inter|noto color emoji)$'
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

apt-get update
apt-get install -y --no-install-recommends \
  ghostscript \
  libreoffice-calc \
  libreoffice-core \
  libreoffice-impress \
  libreoffice-writer \
  pandoc \
  poppler-utils \
  qpdf \
  tesseract-ocr \
  tesseract-ocr-eng

command -v pdftotext pdftoppm pdfinfo pdftocairo qpdf gs pandoc tesseract soffice

apt-get clean
rm -rf /var/lib/apt/lists/*
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

packages=(
  pillow
  markdown==3.11
  odfpy==1.4.1
  openpyxl==3.1.5
  pandas==3.0.6
  pdfplumber==0.11.10
  pypdf==6.19.0
  pytesseract==0.3.13
  python-docx==1.2.0
  python-pptx==1.0.2
  reportlab==5.0.1
  xlsxwriter==3.2.9
)

if ! uv pip install --system --break-system-packages "${packages[@]}"; then
  python3 -m pip install --break-system-packages "${packages[@]}"
fi

rm -rf /root/.cache/pip /root/.cache/uv

python3 -c 'import PIL; print(PIL.__version__)'
python3 -c 'import docx, markdown, odf, openpyxl, pandas, pdfplumber, pptx, pypdf, pytesseract, reportlab, xlsxwriter'
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

export PLAYWRIGHT_BROWSERS_PATH=/opt/playwright/browsers
export PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64

npm install --global --prefix /opt/playwright \
  "playwright@${PLAYWRIGHT_VERSION:?}" \
  "chrome-remote-interface@${CDP_VERSION:?}" \
  "devtools-protocol@${DEVTOOLS_PROTOCOL_VERSION:?}"
/opt/playwright/bin/playwright install --with-deps chromium

npm cache clean --force
apt-get clean
rm -rf /var/lib/apt/lists/*

chown -R ubuntu:ubuntu /opt/playwright/browsers
chmod -R a+rX /opt/playwright
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

version="${YQ_VERSION:?}"
expected="${YQ_SHA256:?}"
binary="/tmp/yq"

curl --fail --silent --show-error --location \
  "https://github.com/mikefarah/yq/releases/download/v${version}/yq_linux_amd64" \
  --output "$binary"
printf '%s  %s\n' "$expected" "$binary" | sha256sum --check --status
install -d -m 755 /opt/reintersect/bin
install -m 755 "$binary" /opt/reintersect/bin/yq
rm -f "$binary"

/opt/reintersect/bin/yq --version | grep -qF "$version"
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

version="${MOUNT_S3_VERSION:?}"
expected="${MOUNT_S3_SHA256:?}"
package="/tmp/mount-s3.deb"

curl --fail --silent --show-error --location \
  "https://s3.amazonaws.com/mountpoint-s3-release/latest/x86_64/mount-s3.deb" \
  --output "$package"
printf '%s  %s\n' "$expected" "$package" | sha256sum --check --status

apt-get update
env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "$package"
apt-get clean
rm -f "$package"

mount-s3 --version
mount-s3 --version | grep -qF "$version"
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

install -d -m 755 /reintersect/sandbox

for entry in $(ls -A /vercel); do
  mv "/vercel/$entry" "/reintersect/$entry"
done

usermod -l reintersect ubuntu
groupmod -n reintersect ubuntu
usermod -d /reintersect reintersect

printf '%s\n' \
  'Defaults always_set_home' \
  'Defaults !env_reset' \
  'Defaults !fqdn' \
  'reintersect ALL=(ALL) NOPASSWD:ALL' \
  > /etc/sudoers.d/sandbox
chmod 0440 /etc/sudoers.d/sandbox
visudo -cf /etc/sudoers.d/sandbox

usermod -aG docker reintersect

test "$(id -u reintersect)" = 1000
test "$(id -g reintersect)" = 1000
id -nG reintersect | tr ' ' '\n' | grep -qx docker

mapfile -t rewritable < <(grep -rlI /vercel /reintersect 2>/dev/null || true)
for file in /etc/environment /etc/passwd- /etc/group- /etc/profile.d/* /etc/sudoers.d/*; do
  if [ -f "$file" ] && grep -qI /vercel "$file" 2>/dev/null; then
    rewritable+=("$file")
  fi
done

if [ "${#rewritable[@]}" -gt 0 ]; then
  printf '%s\0' "${rewritable[@]}" | xargs -0 sed -i 's#/vercel#/reintersect#g'
fi

install -d -o reintersect -g reintersect \
  /reintersect/sandbox/.reintersect \
  /reintersect/sandbox/.reintersect/commands \
  /reintersect/sandbox/.reintersect/toolchains \
  /reintersect/sandbox/repositories
install -d -m 700 -o reintersect -g reintersect /reintersect/sandbox/.reintersect-attachments
install -d -m 755 /mnt/reintersect-attachments

chown -R reintersect:reintersect /reintersect
rm -rf /vercel

test ! -e /vercel
EOF

WORKDIR /reintersect/sandbox

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

rm -rf /etc/update-motd.d

install -d -m 755 /etc/profile.d
cat >/etc/profile.d/99-reintersect-banner.sh <<'BANNER'
case $- in
  *i*) [ -t 1 ] && cat /etc/motd ;;
esac
BANNER
chmod 644 /etc/profile.d/99-reintersect-banner.sh

test ! -e /etc/update-motd.d
EOF

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

sudo -u reintersect git config --global credential.https://github.com.helper '!gh auth git-credential'

test "$(sudo -u reintersect git config --global --get credential.https://github.com.helper)" = '!gh auth git-credential'
EOF

RUN --mount=type=bind,source=harness,target=/tmp/reintersect-harness <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

sources=/tmp/reintersect-harness
index="$sources/bootstraps.json"
harnesses="$(jq -r 'keys[]' "$index")"

for harness in $harnesses; do
  recipe_files="$sources/$(jq -er --arg harness "$harness" '.[$harness].source' "$index")"
  directory="$(jq -er --arg harness "$harness" '.[$harness].directory' "$index")"
  marker="$(jq -er --arg harness "$harness" '.[$harness].marker' "$index")"
  mapfile -t commands < <(jq -r --arg harness "$harness" '.[$harness].commands[]' "$index")

  sudo -u reintersect -H install -d "$directory"
  sudo -u reintersect -H cp -R "$recipe_files/." "$directory/"
  cd "$directory"
  for command in "${commands[@]}"; do
    sudo -u reintersect -H bash -c "$command" </dev/null
  done
  sudo -u reintersect -H touch "$directory/$marker"
done

cd /
install -D -m 644 "$index" /opt/reintersect/harness/bootstraps.json
rm -rf /reintersect/.cache/pnpm

for harness in $harnesses; do
  test -f "$(jq -r --arg harness "$harness" '.[$harness].directory + "/" + .[$harness].marker' "$index")"
done
EOF

ARG AGENT_PLUGIN_VERSION=0.4.0
ARG AGENT_PLUGIN_SHA256=a724e8a5d97d7e84b7c56e41ee8609582441abb7e2b8705f629c3114d72b7e02
RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

version="${AGENT_PLUGIN_VERSION:?}"
expected="${AGENT_PLUGIN_SHA256:?}"
bundle="/tmp/reintersect-agent.mjs"

curl --fail --silent --show-error --location \
  "https://raw.githubusercontent.com/reintersect/agent-plugins/v${version}/plugins/claude-code/dist/reintersect-agent.mjs" \
  --output "$bundle"
printf '%s  %s\n' "$expected" "$bundle" | sha256sum --check --status
install -d -m 755 /opt/reintersect/agent-plugin
install -m 644 "$bundle" /opt/reintersect/agent-plugin/reintersect-agent.mjs
printf '%s  %s\n' "$expected" reintersect-agent.mjs >/opt/reintersect/agent-plugin/reintersect-agent.mjs.sha256
rm -f "$bundle"

node --check /opt/reintersect/agent-plugin/reintersect-agent.mjs
EOF

ENV HOME=/reintersect
ENV PATH=/opt/reintersect/bin:/reintersect/.local/bin:/reintersect/.global/pnpm/bin:/reintersect/.global/npm/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright/browsers
ENV PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64
ENV REINTERSECT_IMAGE_MANIFEST=/etc/reintersect/image.json
ENV REINTERSECT=1
ENV REINTERSECT_SANDBOX=1

RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

export HOME=/root
version="${ES_MODULE_LEXER_VERSION:?}"
runtime=/opt/reintersect/runtime

install -d -m 755 "$runtime"
npm install --prefix "$runtime" --no-save --no-package-lock --no-audit --no-fund \
  "es-module-lexer@${version}"
rm -f "$runtime/package.json" "$runtime/package-lock.json" "$runtime/node_modules/.package-lock.json"
npm cache clean --force

chown -R root:root "$runtime/node_modules"
chmod -R u=rwX,go=rX "$runtime/node_modules"

test "$(node -p "require('$runtime/node_modules/es-module-lexer/package.json').version")" = "$version"
EOF

COPY --chmod=644 motd.txt /etc/motd
COPY --exclude=**/node_modules runtime/ /opt/reintersect/runtime/
COPY --chown=reintersect:reintersect --chmod=600 runtime/attachments-config /reintersect/sandbox/.reintersect-attachments/config
COPY --chmod=755 boot.sh verify.sh /opt/reintersect/
COPY --chmod=755 runtime/reintersect-memory-hook /opt/reintersect/bin/reintersect-memory-hook
RUN install -d -m 755 /etc/claude-code /etc/codex
COPY --chmod=644 runtime/claude-code-managed-settings.json /etc/claude-code/managed-settings.json
COPY --chmod=644 runtime/codex-hooks.json /etc/codex/hooks.json
COPY --chmod=644 runtime/codex-config.toml /etc/codex/config.toml

ARG MANIFEST_HASH
ARG IMAGE_TAG
RUN <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

version_of() {
  "$@" 2>&1 | grep -oE '[0-9]+(\.[0-9]+)+' | head -n1
}

major_minor() {
  printf '%s' "$1" | cut -d . -f 1,2
}

major_series() {
  printf '%s.x' "$(printf '%s' "$1" | cut -d . -f 1)"
}

imagemagick_version_output() {
  if command -v magick >/dev/null 2>&1; then
    magick --version
    return
  fi
  convert --version
}

formatted_version() {
  format="$1"
  shift
  version="$(version_of "$@")"
  case "$format" in
    series) major_series "$version" ;;
    python) printf '%s.x' "$(major_minor "$version")" ;;
    *) major_minor "$version" ;;
  esac
}

tool_versions() {
  while read -r key format command; do
    printf '%s\t%s\n' "$key" "$(eval "formatted_version $format $command")"
  done <<'TOOLS'
node series node --version
pnpm series pnpm --version
bun minor bun --version
uv minor uv --version
python python python3 --version
rg minor rg --version
gh minor gh --version
jq minor jq --version
tmux minor tmux -V
git-lfs minor git-lfs version
imagemagick minor imagemagick_version_output
ffmpeg minor ffmpeg -version
pillow minor python3 -c 'import PIL; print(PIL.__version__)'
poppler minor pdftotext -v
qpdf minor qpdf --version
ghostscript minor gs --version
pandoc minor pandoc --version
tesseract minor tesseract --version
libreoffice minor soffice -env:UserInstallation=file:///tmp/reintersect-manifest-libreoffice --headless --version
mount-s3 minor mount-s3 --version
TOOLS
}

font_families() {
  fc-list : family | tr ',' '\n' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' | sort -u
}

present_fonts() {
  families="$(font_families)"
  for family in "DejaVu Sans" "Noto Sans" "Inter" "Noto Color Emoji"; do
    if printf '%s\n' "$families" | grep -qxiF "$family"; then
      printf '%s\n' "$family"
    fi
  done
}

boolean() {
  if "$@" >/dev/null 2>&1; then printf 'true'; else printf 'false'; fi
}

harness_version() {
  directory="$(jq -er --arg harness "$1" '.[$harness].directory' /opt/reintersect/harness/bootstraps.json)"
  jq -er --arg package "$2" '.dependencies[$package]' "$directory/package.json"
}

claude_code_version="$(harness_version claudeCode @anthropic-ai/claude-code)"
codex_version="$(harness_version codex @openai/codex)"

install -d -m 755 /etc/reintersect

jq -n \
  --arg manifestHash "${MANIFEST_HASH:-unbuilt}" \
  --arg playwright "${PLAYWRIGHT_VERSION:?}" \
  --arg cdp "${CDP_VERSION:?}" \
  --arg claudeCode "$claude_code_version" \
  --arg codex "$codex_version" \
  --arg agentPlugin "${AGENT_PLUGIN_VERSION:?}" \
  --argjson script "$(boolean command -v script)" \
  --argjson tools "$(tool_versions | jq -Rn '[inputs | split("\t")] | map({ key: .[0], value: .[1] }) | from_entries')" \
  --argjson fonts "$(present_fonts | jq -Rn '[inputs]')" \
  '{
    schemaVersion: 1,
    manifestHash: $manifestHash,
    tools: ($tools + { script: $script }),
    runtime: {
      browserDaemon: "/opt/reintersect/runtime/browser-daemon.mjs",
      browserClient: "/opt/reintersect/runtime/browser-client.mjs"
    },
    playwright: {
      version: $playwright,
      browsersPath: "/opt/playwright/browsers",
      packagePath: "/opt/playwright/lib/node_modules/playwright",
      launchArgs: []
    },
    cdp: {
      version: $cdp,
      packagePath: "/opt/playwright/lib/node_modules/chrome-remote-interface"
    },
    harness: {
      claudeCode: $claudeCode,
      codex: $codex,
      agentPlugin: $agentPlugin
    },
    fonts: $fonts
  }' >/etc/reintersect/image.json

rm -rf /tmp/reintersect-manifest-libreoffice
rm -rf /reintersect/.cache/dconf
chmod 644 /etc/reintersect/image.json
EOF

USER reintersect
