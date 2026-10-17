# @reintersect/sandbox-image

Prebaked Vercel Sandbox image for the coding agent. The authoritative reference is
[`docs/operations/sandbox-image.mdx`](../docs/operations/sandbox-image.mdx).

## Local loop

```sh
pnpm sandbox:hash     # 12 hex chars over the tracked sandbox sources
pnpm sandbox:build    # docker buildx build --platform linux/amd64 --load
pnpm sandbox:verify   # runs /opt/reintersect/verify.sh --json, writes manifest.json
pnpm sandbox:shell    # interactive bash in the built image
```

Repeat build and verify until every line reads `ok`, then commit the regenerated
`manifest.json`. CI rebuilds the image and fails when its verify output differs from the
committed file.

`manifest.json` and this README are excluded from the manifest hash, so regenerating the
manifest never invalidates the tag that produced it.

## Apple Silicon

`--platform linux/amd64` runs under emulation on Apple Silicon. Keep it: the shipped manifest
must come from an amd64 verify. `SANDBOX_PLATFORM=linux/arm64` builds and verifies natively for
quick iteration, but never commit a manifest produced that way.

`SANDBOX_BASE_IMAGE` overrides the base. It defaults to the `universal` stage inside
`Dockerfile`, which carries the upstream `vercel/sandbox` ubuntu and universal definitions; set it
to a registry reference to build on a pulled base instead.

## Document tooling

The image converts and produces the files agents read from `/reintersect/attachments` and
publish from `/reintersect/out`: poppler-utils (`pdftotext`, `pdftoppm`, `pdfinfo`,
`pdftocairo`), qpdf, Ghostscript, pandoc, Tesseract with English data, headless LibreOffice
(Writer, Calc, Impress) as `soffice`, ffmpeg, and the Python libraries pypdf, pdfplumber,
python-docx, openpyxl, XlsxWriter, python-pptx, ReportLab, odfpy, pandas, Markdown,
pytesseract and Pillow.

## Layout

```
Dockerfile              vendored vercel/sandbox base stages plus the Reintersect layers,
                        one provisioning heredoc RUN per concern, apt packages in the first
motd.txt                the login banner, installed at /etc/motd
runtime/                sandbox-side scripts baked to /opt/reintersect/runtime, including the
                        preview gateway (preview-gateway.mjs) and its preload and warm modules,
                        plus the memory hook wrapper and the Claude Code and Codex hook configs
                        installed at system paths
harness/                the pinned harness bootstraps and their markers, prebaked into
                        /reintersect/.ai-sdk-harness; generated, rerun harness:bootstrap in
                        packages/effect after any adapter or pin change
skills/                 skills baked to /opt/reintersect/skills; the app builder skill the worker
                        points every agent at when the app builder is on
boot.sh                 idempotent per-session start of dbus, avahi, and dockerd, then the runtime lock
verify.sh               the acceptance suite and the manifest writer
scripts/                the local build, verify, shell, and hash entry points
package.json            exports runtime/ and manifest.json to the worker, and pins es-module-lexer
                        at the same version as the Dockerfile's ES_MODULE_LEXER_VERSION
manifest.json           committed output of verify --json
```
