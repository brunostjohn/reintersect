---
title: "Agent skill consolidation handover"
description: "What exists today for a weekly self-retro in which Reintersect proposes changes to its own skills, and how the loop, its safety rules and its metrics should work."
icon: "graduation-cap"
---

This is a handover for work that is decided but not built. The proactive @Reintersect build
(prompt `"10"`, the notepad, levels, calibration, routines and watches) shipped without it. Read
[Circle agent](/architecture/circle-agent) first; this page assumes it.

## The goal

Once a week, Reintersect looks back at how it did and proposes changes to its own skills: the
guidance it follows when it answers, speaks up, or stays quiet. People approve or reject each
proposal. Nothing changes in production until a person merges it and the circle agent eval passes.

The retro answers three questions with evidence:

- What did people correct, delete or dismiss, and is there a pattern?
- Which standing instructions did people give in more than one circle, so they belong in the
  agent's defaults instead of in each circle's notepad?
- Which tool calls failed or were refused often enough that the guidance around them is wrong?

## Inputs that exist today

| Input | Where | What it gives the retro |
| --- | --- | --- |
| Notepad notes | `CircleAgentNote` (`packages/database/prisma/circleAgentNotepad.prisma`) | Every note with its `kind`, `audience`, `authorKind`, `authorMemberId`, `editedAt`, `requestedByMemberId` and `sourceTurnId`. A note a member rewrote has `editedAt` set and a member author. `instruction` and `preference` notes are what people asked for in their own words |
| Deleted and edited notes | PostHog `circle_agent_note_deleted` and `circle_agent_note_edited` (`kind`, `audience`, `author_kind`, `surface`) | Deletes leave no row, so the event is the only record. It carries no text. Counts by kind and author show which agent-written notes people throw away |
| Done notes | `CircleAgentNote.status = done`, kept 14 days (`NOTE_DONE_RETENTION`) | Recently finished follow-ups |
| The action ledger | `CircleAgentAction` (`circleAgent.prisma`) | One row per connection call, memory write, pin, check back, note, routine, watch and DM read, with `kind`, `effect`, `toolkit`, `toolName`, `status` and a closed `failureCategory`. Tool arguments are never stored |
| Turns | `CircleAgentTurn` | `trigger`, `outcome`, the stored `plan` and, for unprompted turns, `origin` with its `detectionId` |
| Proactive outcomes | `ProactiveMessage.outcome` and `ProactiveFeedbackEvent.signal` (`helpful`, `unhelpful`, `dismissed`, `replied`, `acted`, `ignored`) | How each chime-in, overlap opener and routine or watch post landed, scored hourly by `score-proactive-outcomes` |
| Detection logs | `CircleTaskLog` rows of task `ambient` and `overlap` | Why Reintersect looked, what it skipped and the Jev scores behind each decision |
| Eval fixtures | `apps/background-jobs/src/evals/circleAgent/fixtures/` (78 today) | The behaviour the agent must keep. Any proposal is tested against them |
| The capability guide | `CAPABILITY_GUIDE` (`apps/background-jobs/src/ai/tools/capabilityGuide.ts`), read through `ReadCapabilityGuide` | The product reference the agent reads when someone asks what it can do |

Two things are missing. Nothing records the text of a reply a person deleted, and
`ProactiveMessage` doesn't record the prompt version that wrote it, only the turn (`turnId`). The
retro can work without both, but a prompt version on `ProactiveMessage` would make before and after
comparisons exact.

## What counts as a skill here

A skill is a named, reviewable piece of guidance that lives in the repository, reaches the circle
agent on every turn it applies to, and is covered by eval fixtures. Today that means:

- a prompt section in `circleAgent/promptSections.ts` or `promptModes.ts`;
- a tool description (the `description` on a `Tool.make`);
- a section of `CAPABILITY_GUIDE`.

These are not skills for this purpose:

- notepad notes, including instructions, which belong to the circle that wrote them and people
  already edit directly;
- the circle agent's code guards (the ledger caps, the voice rewrite, the citation guard, the
  read-only refusal, the taint rule), which change only through ordinary engineering;
- the coding agents' skills under `.agents/skills/`, which are for people and coding agents
  working on the repository.

The prompt sections that eval tuning showed seesaw when edited alone (`followUpSection`,
`connectionTargetRules`, `runRules`, the untrusted section, `decisionSection`, `scheduleSection`,
`chatReadSection`, `callReadSection`, `endingSection`) stay off limits to the retro. It may flag
them for a person but never proposes text for them.

## The loop

Weekly, per deployment rather than per workspace, because a skill is shared code.

1. **Cluster.** Read the inputs above for the last 7 days. Group instruction and preference notes
   from public circles by meaning (embeddings over the note text, then a model pass to name each
   cluster). Group negative proactive outcomes by scene and level, and refused or failed tool
   calls by tool and failure category. Keep only clusters that span at least three circles in at
   least two workspaces, so one team's habit never becomes everyone's default.
2. **Diff.** For each cluster, name the skill it touches and draft the smallest change to that
   skill's text that would have changed the outcome. Write a new or changed eval fixture for each
   change, from synthetic people and circles, never from the real conversation.
3. **Open a PR.** Use a run on the workspace's GitHub integration, the path coding runs already
   use, to open a draft PR against the Reintersect repository with the text changes, the fixtures
   and a description that states each cluster's size and the evidence counts. Bump
   `CIRCLE_AGENT_PROMPT_VERSION` when a prompt section changes.
4. **Gate on evals.** CI runs `pnpm evals circle-agent validate`. A person runs the paid
   `circle-agent run` on the changed fixtures and then the full corpus, as with any prompt change,
   and compares against the last run with a matching identity (prompt version, provider, model,
   corpus hash, metric and simulator versions). A proposal that regresses any matched pair is
   closed.
5. **Post to a circle.** Reintersect posts a short summary in the engineering circle the
   workspace chose for it: how many clusters it found, the PR link, and which proposals it
   dropped and why. Approval is a Decision on that conversation, so the reasoning lives with the
   record.

## Safety

- **No auto-merge.** The PR is a draft opened by the integration, and only a person can mark it
  ready and merge it. The retro never pushes to `dev` or `main` and never edits a deployed prompt.
- **No private text in PRs.** A PR, its fixtures and its description carry counts, scene names,
  tool names and synthetic examples only: no message text, note text, names, circle names or
  workspace names. DMs are never read. Private circles contribute counts and metadata only (a
  note's kind, an outcome, a tool name), never text, so a private circle can make a cluster bigger
  but can't shape what it says.
- **Fail closed.** If the eval can't run, or a cluster can't be described without private text,
  the proposal is dropped and the summary says so.
- **One change per skill per week**, so a regression points at one PR.
- **The code guards stay in code.** The retro can't relax a cap, a refusal or a privacy rule by
  rewording a prompt; those changes go through normal review.

## Open questions

- Which circle hears the weekly summary, and is it the same for every deployment?
- Should a cluster that only one workspace produces become a suggestion for that workspace's
  notepad instead of a skill change?
- Does the retro need a budget of its own, and on whose subscription does it run? The pool is per
  workspace, and this loop isn't.
- How long do we keep a closed proposal so the retro doesn't propose it again next week?
- Should `ProactiveMessage` record the prompt version that wrote it?

## Metrics

- Proposals opened, merged and closed per week, and the share merged.
- For merged changes, the week-over-week change in the targeted outcome: negative proactive
  outcomes for that scene and level, refusals for that tool, or deletions of that note kind.
- Eval movement on the changed fixtures and the full corpus for every merged change.
- Notepad instructions people still write for something a merged change now covers (should fall).
- Time from cluster to merge.
