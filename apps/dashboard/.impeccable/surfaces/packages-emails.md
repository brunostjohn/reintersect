---
version: 1
slug: "packages-emails"
primary_target: "packages/emails"
related_targets: ["apps/shared/src/routes/email","apps/shared/static/email","apps/shared/scripts/generateEmailAssets.ts","apps/background-jobs/src/lib/email.ts","apps/background-jobs/src/scripts/sendTestEmails.ts"]
---

# Emails surface brief

## Scope

Every transactional email in `packages/emails`: the sign-in link, the sign-in code, the workspace invite, the new-admin note, the call invite and cancellation, the call reminder and the guest call recap. They share one shell (`EmailShell`), the primitives in `src/components`, the palette and scale in `src/theme.ts`, the dark-mode sheets in `src/styles.ts` and `renderEmail` (HTML plus a tuned plain-text part). The worker sends them through `renderedEmail` in `apps/background-jobs/src/lib/email.ts`. The share app serves the assets: `/email/*.png` and `/email/geist-*.woff2` (static, generated), `/email/face/<seed>/<initials>.png` (facehash faces) and `/email/workspace/<seed>/<initials>.png` (workspace initials tiles). Visitor mode: Read. Built on 2026-09-29: the shell first (three variants, Bruno picked Editorial with changes), then every email moved onto it.

## Audience and job

Anyone Reintersect writes to: members signing in or joining a workspace, and guests without an account who were invited to a call or sent its recap. The reader's job is to understand in one glance who is asking what, and to act once: join, answer, sign in, accept, read the recap.

## Action and proof

One violet primary action per email; everything else is a neutral text link. Proof that a person sent it: their face beside the Reintersect dots (the real photo, otherwise the facehash the app shows them with) and their words in a quote. A workspace shows its logo in a rounded square beside its name. The footer says why the email came, offers a manage link where one exists, carries the postal address and signs off with the word "reintersect".

## Constraints

Decided by Bruno on 2026-09-29, binding:

- Light first with a real dark mode. The dark palette is hand-tuned under `prefers-color-scheme: dark` (Apple Mail, iOS Mail, Outlook for Mac) and restated under Outlook.com's `[data-ogsc]`/`[data-ogsb]`. Gmail and Outlook for Windows invert on their own; the guards are `color-scheme` metas, live text everywhere, a mid-luminance violet, and a 1px white halo on the light logo PNGs.
- Both palettes derive from the app's zinc tokens; violet is the brand-600 family and only the signal. The dots are one ink colour.
- Geist 400/500/600 as a web font, falling back to `-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif`.
- One left-aligned column of 560px, like a message from a person. Hairlines and spacing, no cards or boxes. Readable at 320px.
- Header: the dots (40px) with the sender's 40px round face beside them; the dots alone when no person sent it (sign-in link and code).
- Faces: the photo (the CDN's 128px JPEG variant once transformed), otherwise the facehash PNG. The URL carries only an opaque seed (the member id, so the face matches the app) and the initials, never a name or email, and is cached for a year.
- Workspaces are rounded squares: the workspace invite shows the logo beside the workspace's name in the body, or an initials tile in the app's workspace colour.
- Times: one time, in the recipient's saved zone (the workspace member with that email), or UTC when there is none, which is every guest today. No second UTC line.
- Guests never see a circle's name or emoji or a conversation title, anywhere: not in the body, the subject, the why line or the calendar attachment. Call emails show the workspace (name and rounded-square logo) and the call's own title, or "Call with {workspace}". Members keep the circle in the app.
- Guests get the summary only: the recap email links to the share page and never mentions a transcript, chat or segment.
- Footer: why you got this (per email), an optional manage link (per email), the postal address in small type, and the word "reintersect" (no dots) as the last line, left-aligned and linked to reintersect.com. Nothing else.
- Assets come from the share origin for the stage (`shareUrl`), passed as `assetOrigin`, never hard-coded to production.
- Every email has our plain-text part (`renderEmail`: headings not uppercased, one line per action, decoration skipped).
- Copy: plain and calm, no em dashes, always "Reintersect".

Refused: the violet header slab, dark-only layouts, cards and boxes, socials, marketing blocks, uppercase kickers, text inside images, colour anywhere but the one button, a second time line.

## Chosen direction and memorable moment

Editorial, as a short letter: the dots and the sender's face at the top of the column, a 30px heading, 17/28 body with generous air, hairline dividers, and the word "reintersect" signing off under the fine print. Quiet (a small wordmark) and Branded (a zinc band with the colour lockup) were built and compared on 2026-09-29 and dropped; so was a byline header (a small face and name under the heading) in favour of the face beside the dots.

Memorable moment: the email opens on the Reintersect dots next to a real person's face, then a sentence from them.

## Unresolved decisions

- The postal address reads "Reintersect, Inc. 28 Geary St, …" (kept verbatim as decided); a comma after "Inc." would read better. Bruno's call.
- Manage links: no guest-facing preference page exists yet, so the reminder and recap emails carry none. Add one when a destination exists (for example the RSVP page for reminders, which needs a per-invite token the reminder job does not have).
- Outlook for Windows gets the 560px column from a conditional ghost table (`src/mso.tsx`); confirm it in a real Outlook.
- Gmail iOS inverts the violet button itself; add the blend-mode trick for the label only if test sends show it turning muddy.

## Direction contract

- THESIS: an email is a short letter from a person in the Signal Room; it refuses the branded slab header and the card stack.
- OWN-WORLD: zinc ink on white (near-black in dark), hairlines, Geist, one violet button, one-colour dots, round faces, rounded-square workspaces.
- STORY: the reader sees who wrote, what they want, and does one thing, in any client and either scheme.
- FIRST VIEWPORT: 560px left-aligned column; the dots with the sender's face, one 30px heading, a title and meta lines, a quoted note, the violet action with a text link beside it.
- FORM: Editorial with the pair header, chosen by Bruno from three pinned shells and two header options; no seed key (pinned by the brief, not dealt).
- FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
