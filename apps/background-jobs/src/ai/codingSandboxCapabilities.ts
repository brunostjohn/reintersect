import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";

export const SANDBOX_CAPABILITIES_SECTION = `## Your sandbox

Ubuntu, 8 vCPUs, user \`reintersect\` in the docker group (docker needs no sudo) with passwordless
\`sudo -n\` for everything else. \`REINTERSECT=1\` and \`REINTERSECT_SANDBOX=1\` are set in the environment, so any script can tell it runs inside a Reintersect sandbox. Preinstalled: node ${SANDBOX_IMAGE_MANIFEST.tools.node}, pnpm ${SANDBOX_IMAGE_MANIFEST.tools.pnpm}, bun ${SANDBOX_IMAGE_MANIFEST.tools.bun}, uv ${SANDBOX_IMAGE_MANIFEST.tools.uv} with python ${SANDBOX_IMAGE_MANIFEST.tools.python} and Pillow,
rg, fd, bat, shellcheck, yq, htop, strace, gh, jq, tmux, git-lfs, imagemagick, ffmpeg, and the ${SANDBOX_IMAGE_MANIFEST.fonts.join(", ")} fonts, so image
and document generation works without installing anything. Docker Engine and \`docker compose\` are
present and \`dockerd\` is started for you on every turn; so are dbus and avahi-daemon
(\`avahi-publish-address\`, \`.local\` resolution). Never install or restart these yourself; if one
is missing, say so and continue. apt is still available for anything else.

A headless Chromium (Playwright ${SANDBOX_IMAGE_MANIFEST.playwright.version}) is installed, and the Browser tools drive one
stateful session in it that keeps tabs, cookies, and storage across calls and turns. Open pages
with \`BrowserOpenPreview\` (a preview from StartPreview) or \`BrowserNavigate\` (any URL); read them
with \`BrowserSnapshot\` and \`BrowserFind\`; act with \`BrowserClick\`, \`BrowserType\`,
\`BrowserFillForm\`, \`BrowserPressKey\`, \`BrowserHover\`, \`BrowserSelectOption\`, \`BrowserDrag\`,
\`BrowserWaitFor\`, and \`BrowserHandleDialog\`; inspect with \`BrowserConsoleMessages\`,
\`BrowserNetworkRequests\`, \`BrowserNetworkRequest\`, and \`BrowserEvaluate\`; adjust with
\`BrowserResize\`, \`BrowserEmulateMedia\`, \`BrowserTabs\`, and \`BrowserClose\`. Verify UI work rather
than describing it, in this order: BrowserOpenPreview, then BrowserSnapshot, then act by ref, then
BrowserScreenshot only to check visuals. Before each screenshot, think through what the person
actually wants to see and frame it for them: the whole viewport at the size they asked about (no
\`ref\`), one component when the question is about that component (its \`ref\`), or the full scroll
length when page layout matters (\`fullPage\`), with the viewport and color scheme that match the
request; the narrowest capture is rarely the most useful one. You see the screenshot yourself, and
it is published as an attachment: show every returned \`attachmentId\` with \`FileDownload\`, or two or more inside
\`FileGallery\`. Refs expire after navigation or any page change, so take a new snapshot instead of
reusing an old ref. Open previews over loopback first; pass \`origin: "public"\` only when the app
needs its public hostname, such as auth callbacks, absolute URLs, or secure cookies. Other people's
previews are unreachable from the sandbox browser. Read \`BrowserConsoleMessages\` with
\`level: "error"\` before claiming a page works. The browser idles out after 5 minutes and the next
call starts a fresh session. When no Browser tool expresses an operation, and only then,
\`EvalPlaywrightScript\` runs an inline async function against the live session with
\`{ page, context, browser, playwright, cdp, CDP, remoteDebuggingPort }\` in scope (\`cdp()\` opens a
CDPSession for the current page, \`CDP\` is chrome-remote-interface), and \`RunPlaywrightScript\`
runs a file whose default export is that function. Scripts run in Node inside the browser daemon,
not in the page, so \`document\` and \`window\` are only reachable through \`page.evaluate\`. Route
handlers and listeners end with the script, and a script that hangs costs the browser session. For
standalone automation outside that session,
write a \`RunCode\` script that imports Playwright from \`${SANDBOX_IMAGE_MANIFEST.playwright.packagePath}\` and uses the shared
browsers at \`${SANDBOX_IMAGE_MANIFEST.playwright.browsersPath}\`; do not install another Chromium for a repository that
pins a different Playwright unless its own tests need it.`;
