---
version: 1
slug: "apps-mobile"
primary_target: "apps/mobile"
related_targets: ["apps/dashboard"]
---

# Reintersect mobile (whole app)

Mode: Operate. Members read, reply and continue work from a phone, often one-handed, in short bursts between other things. Parity reference is the shipped web dashboard; Lists, interactive terminals and keyboard shortcuts are out.

Settled with the user 2026-10-02: native iOS 26 chrome, tabs Home, Inbox, Agents, plus the detached search circle. Revised by the user 2026-10-03: the content mirrors the web app's mobile layout (Geist, lucide, zinc tokens, web settings) under that native Liquid Glass chrome. The 2026-10-02 SF Pro, SF Symbols and inset-grouped settings decisions are withdrawn.

## Direction contract

THESIS: Reintersect on a phone is the web app at phone width wearing native Liquid Glass chrome. Below the header every surface looks like `apps/dashboard` does on a phone; divergence from the web is the bug.
OWN-WORLD: the web's structure, components, Tailwind sizes, zinc neutrals and lucide icons (the web's icon for the same action; generated template PNGs in native chrome), Geist type, one violet tint (#773aed light, #9068f7 dark) on interactive elements, selection and unread only, facehash avatars (round people), bare circle emoji, square workspace marks, agent Blobatars. Chrome is native: stack headers with the glass back button, `Stack.Toolbar` items and UIMenus, native tabs, native sheets and search bars, a strong progressive header blur. The PWA's own top bar is never reproduced. Settings are the web's settings (in-content heading, outlined `rounded-xl border` cards, full-width dividers, bordered fields), not the iOS Settings app.
STORY: Open, see what moved since last time, open it, answer in place, leave. Nothing asks for a second navigation mode.
FIRST VIEWPORT: No Home title. Native glass bar items (workspace switcher left; settings and compose right), setup checklist and upcoming calls when present, favourites then circles with unread counts, people; glass tab bar with the detached search circle.
FORM: canon (the web layout is the canon), position 1, seed key: user-pinned, no roll.
REBUILD STATUS: post view and settings are at web parity. Home, the circle feed and hero, Inbox, Agents, DMs, Search, the composer, calls and onboarding are still on the earlier native-styled layouts with lucide, Geist and the zinc tokens applied; each moves to web parity as its own pass, against the matching web component.
FINISH: unreviewed and undocumented is unfinished; each rebuild ends with a side-by-side check against the web capture, the finish review, the verdict, DESIGN.md updated, and every shipping raster carrying its provenance
