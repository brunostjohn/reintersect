---
name: graphite
description: Reintersect Graphite mechanics for inspecting, creating, navigating, restacking, and submitting stacked branches. Use for gt commands or stack topology; also load pr-flow for PR boundaries, merge approval, branch naming, and deployment policy.
allowed-tools:
  - "Bash(gt *)"
  - "Bash(git add *)"
  - "Bash(git diff *)"
  - "Bash(git status *)"
  - "Bash(git branch *)"
  - "Bash(gh pr *)"
---

# Graphite

Use Graphite for stack mechanics. Load `pr-flow` before creating, submitting, merging, or
restructuring PRs. `pr-flow` owns the integration branch, branch names, PR sizing, approval gates,
and deployment policy; this skill never overrides it.

## Safety boundary

- Inspect the current branch, worktree status, stack topology, parents, and live PR metadata before
  changing a stack.
- Never assume `main` is the stack base. In this repository, `main` is production and ordinary PRs
  land through `dev`.
- Do not stash, reset, run direct `git rebase`, skip commits, force-delete branches, or delete an
  upstack/downstack as a routine Graphite repair.
- Do not stage, commit, submit, merge, or push unless the user authorized that operation.
- Preserve unrelated dirty files. Use explicit file paths with `git add` when staging is authorized.
- Treat a dry run as inspection, not approval to perform the real submission.

## Inspect first

```sh
git branch --show-current
git status --short
gt ls
gt branch info
```

When PR state matters, inspect it rather than inferring it from local branches:

```sh
gh pr view --json number,title,body,baseRefName,headRefName,isDraft,state,statusCheckRollup
```

If a branch is untracked, determine its intended parent from the requested stack and current
topology. Track that explicit parent; never default it to `main`:

```sh
gt track --parent <intended-parent>
```

## Common mechanics

| Need | Command |
| --- | --- |
| Inspect the stack | `gt ls` |
| Inspect the current branch | `gt branch info` |
| Move one branch up or down | `gt up`, `gt down` |
| Move to stack endpoints | `gt top`, `gt bottom` |
| Check out a known branch | `gt checkout <branch>` |
| Create the next branch from staged changes | `gt create <branch> -m "<conventional commit>"` |
| Amend the current branch from staged changes | `gt modify -m "<conventional commit>"` |
| Rename the current branch | `gt rename <branch>` |
| Change the declared parent | `gt track --parent <branch>` |
| Reorder a branch | `gt move` |
| Restack tracked descendants | `gt restack` |

Before `gt create`, use the branch convention in `pr-flow` and verify that staged changes are the
intended PR boundary. Every PR must be coherent and independently valid; do not split solely to
maximize PR count.

## Restacking

Before restacking:

1. Inspect `gt ls` and `git status --short`.
2. Confirm which branches Graphite will move.
3. Preserve unrelated worktree changes.
4. Run `gt restack` only when that scope matches the requested operation.

If conflicts occur, stop and inspect the conflicted files and stack topology. Do not automatically
skip commits or replace Graphite with a direct rebase. Continue only when the resolution preserves
the intended diff at every stack level.

Afterward, compare the affected range or branch diffs and rerun validation appropriate to each PR.

## Submission

For a scoped update of only the current PR, inspect the exact action first:

```sh
gt submit --no-interactive --no-stack --update-only --dry-run
```

Only after the user authorizes submission, repeat without `--dry-run`:

```sh
gt submit --no-interactive --no-stack --update-only
```

Use full-stack submission only when the user explicitly requests the stack and the inspected
topology matches that scope:

```sh
gt submit --no-interactive
```

Read live PR bodies back after updates when correctness matters; automation may rewrite them.
Submission does not authorize merge or deploy.

## Handoff

Report:

- inspected stack and parentage;
- branches changed or submitted;
- local validation and live CI status separately;
- any conflicts, skipped operations, or uncertain topology;
- remaining approval gates from `pr-flow`.
