---
version: 1
slug: "apps-dashboard-src-lib-components-teams-postview"
primary_target: "apps/dashboard/src/lib/components/teams/postView"
related_targets: ["apps/dashboard/src/lib/components/teams/postView/nudges"]
---

# Post view surface brief

## Scope

The conversation page at `apps/dashboard/src/lib/components/teams/postView` (post, decision, agent runs, actions row, replies, composer). This brief covers the conversation nudges added on 2026-09-03; the rest of the page keeps its incumbent design. Visitor mode: Operate.

## Audience and job

A member reading or replying in a discussion. The two things the product needs them to do once, and then do on their own: resolve a discussion into a decision, and hand a decision to an agent.

## Action and proof

Decide: after real discussion (two replies from two people), one line names who weighed in and offers Resolve; tapping it resolves immediately, the line reads "Working on it…", and the decision card appears. Execute: once a decision is published, one line offers Execute (or, without a plan, points at connecting one); tapping it opens the execute dialog. Proof is the artifact appearing on the page, not a toast.

## Constraints

Never a tour, a modal, a badge, or a pulse. One card at a time, never violet (Send stays the page's action). The card is the ghost of the artifact it produces, in the artifact's own slot. Each nudge lives until the member's first decision or first execution, then never again; dismissing hides it on that post; and a member older than fourteen days in a workspace that already has a decision or an execute run never sees either. Nothing shows until the activation queries are complete. Copy names people honestly from a list capped at three ("Ana, Sam and others have weighed in.").

## Chosen direction and memorable moment

A mid-weight dashed card in the artifact's slot: a small icon disc, a one-line title, one muted line, and a neutral button plus X on the right; smaller than the decision card, larger than an agent run row. The Decide card sits where the decision card will appear and is replaced in place by the resolving card and then the decision; the Act card sits where the agent run will appear. It enters once with a short rise and fades when replaced.

Memorable moment: the card becomes the thing. Tap Resolve on the ghost and it turns into the decision, in the same place, with the people who spoke named in it.

## Unresolved decisions

- Whether contextual nudges should extend beyond decide and execute (for example, inviting a teammate from a thread). Not built.

## Direction contract

- THESIS: the product nudges at the exact place and moment an action becomes right, then goes silent for good; the category default it refuses is the onboarding tour and the persistent tip.
- OWN-WORLD: zinc chassis, the nudge is a dashed mid-weight row card with an icon disc and an ink button, no violet, one at a time.
- STORY: the member reads a thread, sees that the people involved have spoken, resolves it in one tap, and is offered an agent for the result.
- FIRST VIEWPORT: unchanged; the nudge appears inline where the action lives, never above the fold as a banner.
- FORM: two conditional ghost cards driven by a pure trigger module, one visible at a time, each in the slot of the artifact it produces.
- FINISH: verified live in Chrome at desktop and phone widths with a second member replying, analytics asserted in tests.
