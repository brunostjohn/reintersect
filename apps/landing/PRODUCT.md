# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Small teams building ambitious things, mostly startups. Most visitors arrive warm, through direct and founder links, then LinkedIn and search. About 28% are on phones, and 45% of September's visitors never passed the first quarter of the page. The page must make sense to the champion who finds it and to the teammates they bring.

## Product Purpose

Reintersect is team chat that doesn't break down at agent speed. People talk the way they do now, and nobody has to write the decision doc, the recap, or the agent's prompt: Reintersect sorts the chat into conversations with a status, answers from the team's context graph, writes up what's agreed as a Decision, and gives agents what they need to do the work. The intended outcome is "I can finally focus on building again."

## Positioning

"Get back to building." The home page tells one story, chat first. Right under the hero, the Slack pile from `/compare/slack` shows everything one "deal 👍" turns into in Slack and links to the side-by-side comparison, so the scenes that follow read as each chore going away (Bruno, 2026-10-25). Each scene names the chore it takes away: asking around, the standup, the decision doc, the ticket and the prompt, the new-hire walkthrough, and circling back after a call. Bruno chose the hero line and every scene's heading and line on 2026-10-24, after asking on 2026-10-20 for the page to sell what teams no longer have to do. Sell outcomes, not verifiability: a link to the source is a detail, never the pitch. "Context graph" is the customer-facing name for what Reintersect learns. Homepage copy uses the serial comma. The product shows each beat; the page never lists features. `/compare/slack` opens on "Turning what your team says into what happens next shouldn't take discipline.", names the pile Slack leaves behind in its first line (the Notion doc, the Linear ticket, the agent's prompt, explaining it again, never being sure you were heard, lost teammates, agents building the wrong thing) and says Reintersect makes it go away. "Talk like you do in Slack. Quit your second job." then shows the same chat in both, with that pile under Slack and the kept decision under Reintersect. Sell the relief of all of it going away, never one moment of it (Bruno, 2026-10-25). The section sells the whole class of follow-up work going away, framed as a second job Reintersect takes over, never one chore such as writing it down. The page never says "coordination", because it reads as blaming the team, and the Slack caption blames the tool (Bruno, 2026-10-25). Then "Slack hears everything your team says and understands none of it." makes three sourced points in Bruno's order: Slack can't (a message is a name, a channel and a timestamp, and Linear or Notion only know what someone, or their agent, was told to write down), Slack won't let anything else (its API terms, Glean cut off, every agent rebuilding answers through Slack search, Claude in Slack's channel notes), and nothing you add lasts (every workaround turns into everyone's job). The data model leads so the argument never rests on Slack's terms alone. Quotes on the page come only from public posts; customer call quotes stay off it (Bruno, 2026-10-25). After that, "Somebody on your team does all of this today." lists every job the pile showed: the Slack cell names the person stuck with each one, an agent appears there only as something someone had to ask or clean up after, and the Reintersect cell leans on conversations tracking their own status so Linear is optional (Bruno, 2026-10-25). Then come a table for teams that already added Claude in Slack, Linear, Notion, a memory layer or their own company brain, Konstantin's quote with his portrait, then Should you switch (Bruno, 2026-10-24). Should you switch says a fast team that cares about its people should want to switch: Switch if names briefing agents being the slow part, somebody finding out last, hand-updating Notion and Linear after every decision, meetings to confirm or rehash what chat already decided, one person catching everyone up, and new teammates staying lost. Stay on Slack if names only enterprise features Reintersect doesn't have yet and being fine waiting on whoever writes the doc, files the ticket, and briefs the agent (Bruno, 2026-10-25). `/about` says plainly who builds it and why. Avoid manifesto language, calling sorting "instant" (the app's speed may be called instant), benchmark numbers, and the banned words in the plan's truth fences.

## Operating Context

Svelte 5 and SvelteKit, Geist Variable, Tailwind through the shared preset, dark only on `#080809`. Five routes: `/` and `/integrations` (both served through Vercel ISR; `/integrations` reads the connector catalogue live at request time), plus `/about`, `/compare/slack` and `/desktop` (all prerendered). `/desktop` offers the Mac download (`https://reinte.rs/desktop`) only to Macs. The error page shares their header and footer. Every page string lives in `src/lib/copy/`. Homepage demo strings live in `src/lib/story/fixtures.ts`. `/compare/slack` uses no scene, and its transcripts are page copy in `src/lib/copy/compare.ts`, so homepage edits never change it (Bruno, 2026-10-20). Its Talk like you do in Slack section is the one place it uses the replica primitives (chat rows, avatars, the Decision card look), so the Reintersect side looks like the real app (Bruno, 2026-10-25). Development uses the worktree's `pnpm stack` landing profile.

The home page is one app canvas, the fictional Fathom workspace, seen from different distances: the hero shows the whole app at work, and five scenes zoom onto the moment that matters. The scene engine in `src/lib/components/scenes/engine/` plays them; its guide is `src/lib/components/scenes/engine/README.md`. The replica primitives in `src/lib/components/replica/` reproduce the dashboard's circle chat.

Every indexable route has its own 2400 × 1260 (2× of 1200 × 630) sharing image, captured from a dev-only `/__og?card=` card and wired in `src/lib/seo/pages.ts`: `static/homepage-og.png` (the wordmark top-left and the hero canvas at its poster frame under the hero dither stand-in) and `static/og/{about,compare-slack,integrations,desktop}.png`. The `/compare/slack` card is the Slack pile beside the calm Reintersect chat (Bruno, 2026-10-25). They are produced only by `pnpm stack exec -- pnpm --filter @reintersect/landing og:capture --card all`, never by a manual screenshot.

## Capabilities and Constraints

- The primary action is "Get early access", which opens app signup at `app.reintersect.com/auth` and forwards an invite `code` (or its `ref` alias) and any `utm_*` parameters. The secondary action is "Talk to us", which opens Fabia's 30-minute Cal.com booking page. `/compare/slack` labels its primary action "Bring your Slack history". The header also has a quiet Sign in link to `app.reintersect.com/auth`, which sends anyone with a session on to their onboarding step or into the app. A member who is signed in and past onboarding sees "Go to app" in the header instead of both, linking to `app.reintersect.com`. There is no email form and no waitlist count.
- Analytics: `landing_cta_clicked`, `landing_demo_controlled` and `landing_scene_reached` for the page, plus `landing_ornament_touched` and `landing_error_viewed`. `/about` relies on `$pageview`. `/compare/slack` relies on `$pageview` plus `landing_cta_clicked` with surface `compare`. `/desktop` records `landing_cta_clicked` with surface `desktop` and destination `download` or `signin`. The header's Sign in records destination `signin` and "Go to app" records destination `app`. `/integrations` records `landing_integrations_searched`, `landing_cta_clicked` with destination `developers` from its developers.reintersect.com link, and `landing_command_copied` when someone copies `npm create reintersect@latest`. Invite codes are stripped from every event before it leaves the browser.
- The demo is one fictional team, Fathom (Maya, Leo and Sam, with Priya joining in the last scene), cutting its onboarding checklist from seven steps to three. No private app data enters the page.
- The current `apps/dashboard` source is the literal reference for geometry, typography, colour, spacing and icons. Replicas are pure functions of their props, inert and hidden from assistive technology. The camera may crop and scale; it never restyles or recomposes the product.
- Truth fences: sorting takes seconds and is never "instant"; the "Reintersect might know" hint appears after a question is sent; the found file is a file shared in Reintersect; agents run on each member's own Claude or ChatGPT plan with no markup; the apps are web, a desktop app and an iOS beta; no benchmark numbers.
- Metadata, JSON-LD, the sitemap, `llms.txt` and the markdown alternates are owned by `src/lib/seo/`; change them there and keep their tests green.
- The footer's postal address and its X, LinkedIn and email links were user-supplied. Terms and Privacy stay out of the footer until those pages exist, a gap Bruno accepted on 2026-10-18.

## Brand Commitments

Reintersect's eleven-dot logo and Geist typography remain. Dark neutrals, off-white text, one violet action per view, and violet ordered dither in the text-free gaps above frames, drawn in two device-pixel cells. The hero field starts as noise and settles into the ordered Bayer screen as conversations form. Scenes 1 and 5 run noise while Reintersect works, then settle a find patch above the source. Scene 2 uses lines, scene 3 a coarse 4×4 Bayer, and scene 4 dots in the agent periwinkle. The closing sculpture and the footer wordmark stay.

The direction is the camera tour: one canvas carries the whole story, and the page never cuts to a diagram or a feature card. One scene plays at a time. A scene starts once half its frame has been visible for 200ms, pauses below half, plays once and holds its final frame until Replay, and resets after eight seconds fully offscreen. Every scene has Pause/Play, Replay and beat dots as real buttons outside the inert frame.

## Evidence on Hand

- September's numbers (PostHog 128045, 2026-09-11 to 2026-10-18, small samples): 45% never passed the first quarter of the page, about 2.6% joined the waitlist, the closing form produced no new signups, and 9% opened any feature card. They describe the page this rebuild replaces.
- User-supplied testimonial, quoted verbatim (product names capitalised): "No one on our team has time to track all our iterations and micro decisions. Since moving to Reintersect, we noticed our conversations shifted from quick questions and repeating stuff to discussing bigger things because everyone (even Claude/Codex) was already on the same page." Supplied by Fabia Becaus on 2026-10-23, replacing the earlier "3 to 7" quote. Attribution: Konstantin Wohlwend, Founder & CEO of Hexclave (YC S24). This is his experience, not a general metric. His portrait was user-supplied on 2026-09-10 and is rendered through the dither screen.
- Backers named on the page: Jeff Dean and Leah Culver, with no amounts. On `/about` each gets the team's portrait and a one-line profile with no role line: public track record only (Jeff's systems work and Discovery Loop, with no current or past employer named; Leah's specs and companies).
- No customer magic-moment line is cleared for public use. No additional customer claims, metrics, logos or portraits may be fabricated.
- Open items: the `/about` bios confirmed by each of the three people and the two backers, and which sorting path "our own models" describes.
- This rebuild has no validation record yet. Its builders ran Biome only; tests, typecheck, build and browser review belong to the orchestrator's QA pass and to CI.

## Product Principles

1. Show the product doing it; never list features.
2. Chat first: the record forms out of ordinary chat.
3. One beat and one line per scene; no paragraphs beside moving frames.
4. Keep time and claims truthful.
5. Let the product carry the spectacle; keep the invitation clear.

## Accessibility & Inclusion

Product frames are decorative, inert, `aria-hidden` and `data-nosnippet`. Every scene keeps a real heading and line in document flow and a screen-reader narration as its figure caption. Pause/Play, Replay and the beat dots are real keyboard-accessible buttons with visible focus outside each frame. Reduced motion shows each finished frame, hides Pause/Play and the cursor, and turns the beat dots into a stepper. The skip link goes to the main content. Phones get the compact app layout at 1× in a fixed-height window with no inner scroll. Animation never gates a CTA.

Testimonial attribution is supported by [Y Combinator](https://www.ycombinator.com/companies/hexclave), [Hexclave](https://www.hexclave.com/), and [Konstantin's site](https://n2d4.github.io/). The quote remains user-supplied; the public sources establish identity and company, not the quote itself.
