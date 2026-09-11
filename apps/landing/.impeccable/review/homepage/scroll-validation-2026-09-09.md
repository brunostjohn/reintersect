# Scroll story validation — 9 September 2026

The homepage retains the approved hero, waitlist, testimonial, footer, and metadata copy. The decorative story follows Compose, Surface, Discuss, Decide, Remember, Execute, Build together, and Complete. Scene structure and styling were checked against the current dashboard composer, post view, Decision, citation, initiation, and agent components listed in the homepage design source map.

## Checks

- `pnpm --filter @reintersect/landing check`: zero Svelte errors or warnings. Existing Vite/Tailwind configuration notices remain.
- `pnpm --filter @reintersect/landing test src/lib/components/homepage/story.test.ts src/lib/components/Waitlist.svelte.test.ts`: 29 tests pass.
- Scoped Biome check and whitespace check pass.
- Production build passes. The adapter reports optional/runtime dependency tracing warnings for Bun, `pg-native`, and `cloudflare:sockets`.
- Official Svelte autofixer reports no issues. DOM measurement effects retain advisory suggestions because they synchronize with rendered geometry.
- Chromium viewport checks cover 320×700, 390×844, 768×1024, 1440×900, 2560×1080, and 3440×1440. No page overflow or caption/workspace overlap was observed at the sampled story states.
- A 720×450 CSS viewport at device scale 2 checks the reflow equivalent of 200% zoom on a 1440×900 display. The early-access input remains reachable by keyboard, with no horizontal overflow.
- Reduced motion presents all eight chapters in a visible linear transcript; the animated stage is hidden. The skip link reaches the real email input.
- At progress 0.765, desktop and both mobile treatments produce identical images after an idle hold and reverse seek. The desktop forward seek also matches. Comparisons exclude the browser's fading overlay scrollbar.
- Full forward/reverse recordings of desktop, focused mobile, and workspace mobile complete with no page runtime errors.
- The 320px Execute dialog pans from its heading to its confirmation without changing native copy or controls. The confirmation is visible before the cursor presses it.
- Both comparison iframes load their requested treatment, with their own phone viewport and complete scroll story.

## Local evidence

Evidence is retained under the checkout's ignored `.playwright-mcp/` directory:

- `mobile-comparison-final.png`
- `freeze-v2-before.png`, `freeze-v2-idle.png`, `freeze-v2-reverse.png`, `freeze-v2-forward.png`
- `execute320-0.709.png`, `execute320-0.727.png`
- `reduced-mobile-story.png`, `zoom-200-equivalent.png`
- `story-videos/desktop-scroll.webm`, `focused-scroll.webm`, `workspace-scroll.webm`

The refreshed 1200×630 sharing image is `apps/landing/static/homepage-og.png`.

## Boundaries

The root uses focused mobile provisionally. `/prototypes/mobile` presents both treatments side by side; final selection and removal of the unused treatment await the user's choice. The comparison route returns 404 outside development. The demo is inert and introduces no product analytics outcomes; the existing waitlist events remain authoritative. No real signup email was sent. Physical phones, Safari, deployment, and production waitlist delivery were not tested. No Git staging, commit, push, or deployment was performed.
