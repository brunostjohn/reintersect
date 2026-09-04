---
version: 1
slug: "apps-dashboard-src-routes-onboarding"
primary_target: "apps/dashboard/src/routes/onboarding"
related_targets: ["apps/dashboard/src/lib/components/ui/sidebar/setup","apps/dashboard/src/lib/components/setup"]
---

# Onboarding surface brief

## Scope

The onboarding wizard at `apps/dashboard/src/routes/onboarding` (owner steps you, workspace, domain, team, tools, plan; joiner steps you, plan, tools; plus join-workspace and join-offer) and the persistent setup checklist at `apps/dashboard/src/lib/components/ui/sidebar/setup`. Visitor mode: Operate.

## Audience and job

Two visitors. A founder or lead who just created an account and wants their team and tools in place with the least ceremony. A teammate who arrived by invite or by a matching email domain and wants to see what the team is doing and whether their own {agents} work.

## Action and proof

Owner success: a workspace with a claimed domain, teammates on the way, GitHub connected with a repository ready for an agent, own plan connected. Joiner success: plan connected and one reply or post made. Proof is shown, not promised. After a claim, "Anyone with @acme.com joins automatically". After GitHub, the actual repositories reached. After a plan connects, the composer goes live.

## Constraints

Every step is skippable except You and Workspace. No wizard progress is persisted: the URL is the source of truth and every completion signal is derived from real data, so a checklist item can never drift from the state it claims. The checklist stays visible on every route until it is complete or dismissed. Steps that already hold their data render the connected state inline, so revisiting is idempotent.

You and Workspace are one-time setup forms. Back is absent when the preceding step is required or the member role is unresolved; it remains available between optional steps. Browser history and direct links to completed required steps redirect to an available step before rendering the form, replacing the invalid history entry. Saved profile and workspace details are edited in Settings.

Refused: gamification (no confetti, points, or streaks), red badges, modal-first steps, feature-tour carousels, invented customer claims, em dashes in copy, a hard-coded agent noun, and "organization" or "team" as tenant nouns.

States each step must carry: team (0 to 50 emails with per-chip rejection reasons), integrations (not connected, waiting with the tab open, connected with an account label, failed with retry, connected by someone else), connectors (suggestion, connecting, connected, failed), provider (none, connecting, connected, stale), domain (claimable, public domain disabled with a reason, claimed elsewhere without naming the other workspace, owner email mismatch), checklist (1 to 7 items, all done, dismissed).

## Chosen direction and memorable moment

Inherit the existing world rather than open a concept tournament. One centered `max-w-md` column with no card frame: a top bar with Back on the left, the brand mark centered, and "Finish later" on the right once the workspace exists; a segmented progress rail ("Step n of N", "Next: X") in place of a labelled stepper; one heading and one sentence; then the field group, or a bordered list of rows on the domain and tools steps (the tools step carries two labelled sections, Integrations for GitHub and Linear and Connectors for everything else, so the distinction is stated rather than implied); one violet primary action with Skip as a text link beneath it.

The setup checklist lives in two places. On Home it is a compact bordered block shaped after the product itself: Reintersect is a place to talk, a record of decisions, and a harness for agents, so the block is one row per part, Talk (invite, domain), Decide (create a conversation in the General circle, create a decision), Act (plan, integrations, connectors). Each row is a 24px tinted disc with the part icon, the part name, and the open steps as chips; on a phone the parts become an accordion, one open at a time with its steps as full-width rows, so the block stays short however many steps remain. The parts borrow the product's existing meaning colours (Discuss blue, Decide amber, Do emerald) as soft tints; a part switches on when its steps are done and its disc turns solid with a check. That is the moment; no metal, no cards, no gradients on Home. The General circle's own emoji sits right before its name in the chip, as it does in the sidebar. Step icons reuse the Settings icons (Blocks, Workflow, Mail). Everywhere else the sidebar carries a compact nudge docked above the account row: the label in a pastel gradient wash (peach, pink, lavender, mint, two slow orbiting washes), a 2px rail with the count, the next three open items with muted step icons, and "See all steps" to Home. The wizard shows the step icon in a neutral disc beside each title; colour stays on Home. The sidebar hides the nudge on Home, and its scroll container fades at whichever edge still has content.

The tools step keeps GitHub and Linear as two full rows under a one-line "Integrations" heading and shows the six connectors as a 3 by 2 grid of logo tiles under a one-line "Connectors" heading, with no explainer paragraphs, so both kinds stay visible at half the height.

Memorable moment: the claim. One switch turns a domain into an open door, the sentence under it changes to "Anyone with @acme.com joins automatically", and the next teammate who signs in is recognized before they type anything.

## Unresolved decisions

- The "Set up for {agents}" action on a GitHub repository targets `/agents` with the prompt in the composer draft until the agents session ships a dedicated route.

## Direction contract

- THESIS: setup is a short, calm corridor with a door out on every wall; the category default it refuses is the feature-tour carousel and the gamified progress dashboard.
- OWN-WORLD: zinc chassis, hairline-bordered rows, one violet action, Facehash and org avatars as the only imagery, phase-synced shimmer for waiting; the setup surfaces are the one deliberate departure from the monochrome chassis: the sidebar label's pastel wash and the three part tints (blue, amber, emerald, borrowed from the Discuss, Decide, Do starters) on Home only, confirmed by Bruno on 2026-09-03; the wizard and the sidebar rows stay neutral.
- STORY: the visitor understands what each connection unlocks in one sentence, does it or skips it, lands in a circle that already has a post to answer, and on Home sees the product as three parts to switch on.
- FIRST VIEWPORT: top bar with brand mark, Back, and Finish later; segmented progress rail with the step count and the next step's name; one heading, one sentence, one field group or bordered row list, violet primary, text Skip; no card frame.
- FORM: linear wizard plus sidebar checklist, first of the ordered structures, no seed key (precisely specified, not dealt).
- FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
