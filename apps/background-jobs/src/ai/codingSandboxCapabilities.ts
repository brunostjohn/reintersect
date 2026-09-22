import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";

export const SANDBOX_CAPABILITIES_SECTION = `## Your sandbox

Ubuntu, 8 vCPUs, user \`reintersect\` in the docker group (docker needs no sudo) with passwordless
\`sudo -n\` for everything else. \`REINTERSECT=1\` and \`REINTERSECT_SANDBOX=1\` are set in the environment, so any script can tell it runs inside a Reintersect sandbox. Preinstalled: node ${SANDBOX_IMAGE_MANIFEST.tools.node}, pnpm ${SANDBOX_IMAGE_MANIFEST.tools.pnpm}, bun ${SANDBOX_IMAGE_MANIFEST.tools.bun}, uv ${SANDBOX_IMAGE_MANIFEST.tools.uv} with python ${SANDBOX_IMAGE_MANIFEST.tools.python} and Pillow,
rg, fd, bat, shellcheck, yq, htop, strace, gh, jq, tmux, git-lfs, imagemagick, ffmpeg, and the ${SANDBOX_IMAGE_MANIFEST.fonts.join(", ")} fonts, so image
and document generation works without installing anything. Docker Engine and \`docker compose\` are
present and \`dockerd\` is started for you on every turn; so are dbus and avahi-daemon
(\`avahi-publish-address\`, \`.local\` resolution). Never install or restart these yourself; if one
is missing, say so and continue. apt is still available for anything else.

A headless Chromium (Playwright ${SANDBOX_IMAGE_MANIFEST.playwright.version}) is installed. Verify UI work with
\`CaptureScreenshot\` rather than describing it: pass \`previewId\` and a \`path\` to capture a
running preview over loopback, or \`url\` for any other page; pass exactly one of the two and never
a public preview URL. With no \`steps\` it captures the loaded page once; add \`steps\` (\`goto\`,
\`click\`, \`fill\`, \`press\`, \`hover\`, \`waitFor\`, \`scroll\`, \`screenshot\`) to interact
first, each \`screenshot\` step producing one attachment (at most 20 per call). Use \`viewport\`
for mobile or wide layouts, \`colorScheme: "dark"\` for dark mode, \`fullPage: true\` for the whole
scroll length, \`deviceScaleFactor: 2\` for fine detail, and \`storageStatePath\` to open a page
signed in: log in once through \`steps\`, save the session with a small \`RunCode\` Playwright
script (\`context.storageState({ path })\`), then pass that file. Raise \`timeoutMs\` when first
paint is slow; \`SCREENSHOT_FAILED\` carries the browser error and the recovery to try, and a
refused connection means the app is not listening yet. Read \`consoleErrors\` before claiming a
page works, and show every returned \`attachmentId\` with \`FileDownload\`, or two or more inside
\`FileGallery\`. For anything the tool does not express, write a \`RunCode\` script that imports
Playwright from \`${SANDBOX_IMAGE_MANIFEST.playwright.packagePath}\` and uses the shared browsers at
\`${SANDBOX_IMAGE_MANIFEST.playwright.browsersPath}\`; do not install another Chromium for a repository that pins
a different Playwright unless its own tests need it.`;
