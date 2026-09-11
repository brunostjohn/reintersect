# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Small teams building ambitious things, initially startups. The homepage must make sense both to a prospective champion and the teammates they invite. Visitors often arrive cold from social, a launch, or a shared link.

## Product Purpose

Reintersect is where teams building ambitious things turn conversations into decisions, and decisions into work done by agents. The context stays with the work. The intended emotional outcome is “I can finally focus on building again.”

## Positioning

Get back to building. Discussion, decisions, and execution form one continuous story. Show recognizable work and the people contributing to it. Avoid founder-only language, abstract infrastructure metaphors, agent-supervision framing, and unsupported productivity claims.

## Operating Context

Svelte 5 and SvelteKit, Geist Variable, Tailwind through the shared preset. The selected Type opening is promoted at `/` with a dark neutral canvas independent of system theme. It uses the product story, fictional workspace, lower page, and waitlist. The error page shares the homepage world, header, and footer; old `/about` and `/manifesto` URLs redirect permanently to `/` from `src/hooks.server.ts`, to be removed after 90 quiet days in Vercel request logs. Development uses the existing worktree `pnpm stack` landing profile.

The Type opening is the homepage authority. `static/homepage-og.png` is the 2400 × 1260 (2× of 1200 × 630) capture of the dev-only `/__og` card: the wordmark and the desktop hero product workspace beneath the hero's ordered-dither light, with no headline copy. Every route shares it through `src/lib/seo/index.ts`, and it is produced only by `pnpm stack exec -- pnpm --filter @reintersect/landing og:capture`, never by a manual screenshot.

## Capabilities and Constraints

- The conversion mechanism is the existing email waitlist, backed by the existing remote form, database, Resend, and background jobs. Teams receive rolling invitations.
- Reuse the shared `Waitlist.svelte` form and leave its existing events unchanged. Capture `waitlist_joined` with hero/closing surface only after confirmed success. No new analytics are needed for the decorative narrative: its illustrative fixture states are not product activation. Do not claim teammate activation has improved before rollout evidence exists.
- Related conversations appear while composing; do not imply every existing thread automatically retrieves context.
- People explicitly initiate Decisions and agent execution. Decisions preserve reasoning, owners, and source citations. Agent execution retains its originating conversation.
- Show the people making the decision and working together with the same agent. Its checks and draft PR return to the conversation alongside the Decision. The Discuss, Decide, Remember, and Build together chapters explain the broader workflow. All demo content is a fictional story about cutting Fathom’s onboarding checklist to three steps; no private app data enters the page.
- Use the actual `apps/dashboard` implementation as the literal reference for geometry, markup, typography, controls, and responsive states. Flat typed fixtures and shared UI primitives reproduce those surfaces without dashboard queries, authentication, editor runtime, or backend simulation. Camera framing may change around the product; the dashboard is not redesigned for the marketing story.
- Preserve the locked hero heading and paragraph, supplied testimonial and attribution, closing heading, and footer wording. Homepage metadata (title, description, Open Graph, JSON-LD, robots, sitemap, llms.txt, and the markdown alternate) is owned by `src/lib/seo/`; change it there and keep its tests green. The existing waitlist remains the conversion path. The footer's postal address and its X, LinkedIn, and email links were user-supplied on 2026-09-10; no legal entity name or copyright line is asserted.
- No new backend or public API is introduced; the homepage uses the approved GSAP client dependency for local demonstration playback.

## Brand Commitments

Reintersect's eleven-dot logo and Geist typography remain. The selected Type homepage uses dark neutrals, off-white text, selective brand violet, and cinematic framing of faithful product components.

The four chapters are Discuss, Decide, Remember, and Build together. They sit in ordinary document flow with their own copy, product frame, and caption. Native page scrolling remains available throughout. Each chapter owns an elapsed-time timeline; scroll position chooses which visible chapter may play, without scrubbing or snapping the page.

At most one chapter plays at a time. A chapter starts after sustained visibility, pauses when it leaves the viewport or the document becomes hidden, and resumes from its saved time when eligible again. It plays once and keeps its final frame until Replay resets it. Pause and Resume are explicit controls. GSAP Core loads lazily when playback is needed; reduced motion and a failed playback import show each chapter's static final frame with its explanatory text.

The hero is a separate static product preview. `HeroPreview.svelte` server-renders desktop and compact layouts, and CSS selects the appropriate layout before JavaScript runs. Published Decisions use normal document flow and intrinsic height, so hydration does not move the body beneath a zero-height card. The desktop frame begins at the top and includes the complete Decision and completed agent card. On phones, a bounded 400–480px teaser with a bottom fade replaces the long full-document preview; the chapter demos provide the complete workflow.

Resolve and Execute illustrate the native Alt-click shortcut with the preset model selection. They start directly without initiation dialogs or an invented initial agent request. Update starts directly from the Decision menu, like Resolve and Execute, and the docked run banner reports it. The agent conversation keeps its origin and later contributions from Leo and Sam.

## Evidence on Hand

- Current dashboard source and observed product screenshots establish UI behavior and styling. The dashboard layout sets its sidebar to 18rem (288px), superseding the initial 256px plan based on the shared primitive default. Chapter cameras preserve that sidebar width; the static hero uses its available width and intrinsic content height.
- Fidelity review compares source geometry, typography, spacing, and interaction structure. Fictional demo content differs from observed app content, so this is not a literal pixel-diff result.
- The shared waitlist has focused coverage for hero/closing attribution, duplicate submission, recoverable errors, and analytics failure after confirmed signup. This does not establish live email delivery. Earlier promoted-root checks covered a previous presentation; they do not validate the current four-chapter playback or decide the mobile treatment.
- Local validation on 2026-09-09 passed: 47 tests, Svelte check with zero errors/warnings, and the production build. Chromium recordings cover all four complete chapters at 1440px and 390px. All 30 click arrivals match the pre-action button centers within 0.06px. SSR and hydrated hero/chapter geometry match at 1440px, 390px, and 320px, with no horizontal overflow. Pause, Resume, Replay, offscreen recovery, and shimmer pause behavior passed at desktop and phone widths; the document-visibility handler was tested with visibility events. Reduced motion at 390px has static final frames, hidden cursors, and no shimmer animation. Physical mobile/Safari behavior and live email delivery were not exercised by these checks.
- User-supplied testimonial, quoted verbatim: “We recently grew our team from 3 to 7. I used to spend half my day making sure everyone was on the same page. Once we moved to Reintersect, I got my full days back.” Attribution: Konstantin Wohlwend, Founder & CEO of Hexclave (formerly Stack Auth, YC S24). This is his experience, not a general metric. Konstantin's portrait was user-supplied on 2026-09-10 (cropped to head and shoulders) and may be rendered through the page's dither screen; the page shows Hexclave's batch as "(YC S24)" and omits the Stack Auth history at Bruno's request.
- The shared waitlist helper shows a fixed 509 placeholder until the existing count endpoint resolves, then rolls to the returned count; a failed submit replaces that line with the retry message. That endpoint adds an existing offset of 407 to database rows; the displayed total is not an independently verified customer or active-team count.
- No additional customer claims, metrics, logos, or portraits may be fabricated.

## Product Principles

1. Make the product understandable to the whole team.
2. Show discussion becoming a Decision and connected execution.
3. Demonstrate initiation and source context honestly.
4. Ask teams to start with one real project.
5. Let the product provide the spectacle; keep the invitation clear.

## Accessibility & Inclusion

Product previews are decorative, hidden from assistive technology, and inert. The four chapter headings, explanations, and captions remain in document flow for everyone. Pause, Resume, and Replay are real keyboard-accessible controls outside each inert frame; reduced motion presents static final frames without playback controls. Keep the early-access skip link, visible navigation focus, and native page, keyboard, touch, link, and form behavior. Mobile must keep the product readable. Animation never gates access to a CTA.

Testimonial attribution is supported by [Y Combinator](https://www.ycombinator.com/companies/hexclave), [Hexclave](https://www.hexclave.com/), and [Konstantin's site](https://n2d4.github.io/). The quote remains user-supplied; the public sources establish identity and company, not the quote itself.
