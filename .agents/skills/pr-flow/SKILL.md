---
name: pr-flow
description: Reintersect PR, merge, and deploy policy - generally cap PRs around 750 source LOC, landing stacks in dev, fixing CI failures, deploying to prod by overwriting main with dev, and post-deploy verification. Use when creating or splitting PRs, merging to dev, checking deploy readiness, deploying to prod, or pushing dev to main.
---

# Reintersect PR Flow

Mandatory policy for every PR, dev merge, and prod deploy in this repo. Stack mechanics
(`gt` commands, navigation, restacking) live in the `graphite` skill; local validation
commands live in `running-tests`. Load those alongside this one.

## Hard rules

1. Never merge to dev without asking the user first — every merge, every time, even when
   all checks are green.
2. Never deploy to prod (any push to `main`) without explicit per-deploy user approval.
   Approval is the only timing gate; there are no freeze windows.
3. Never blind-rerun failing checks. Investigate first; rerun only after the cause is
   understood. A PR that only went green through rerolls does not merge.
4. Pre-existing CI failures in areas a PR touches belong to that PR's author, even when
   the change did not cause them.
5. A user-facing change must include privacy-safe product analytics at its authoritative outcome
   boundary, or the PR body must explain why no event is appropriate. Load `product-analytics` to
   review that decision.

## Authoring PRs

- Cap: ~750 changed source lines per PR (additions + deletions together). Excluded from
  the count: `pnpm-lock.yaml`, generated output (Prisma/Zero codegen), and binary assets.
  Count with:

  ```bash
  git diff --numstat origin/dev...HEAD -- ':(exclude)pnpm-lock.yaml' | awk '$1 != "-" { total += $1 + $2 } END { print total }'
  ```

  (`--numstat` reports `-` for binaries, so they drop out; subtract generated paths from
  the total manually when the diff includes them.)
- Over the cap → normally split into a Graphite stack. Every PR in the stack must independently
  build, typecheck, and test green — no "part 2 fixes part 1" stacks. Do not split a cohesive
  refactor when doing so would require a multi-stage partial migration or temporarily maintaining
  two implementations solely to satisfy the size heuristic. State that reason in the PR body and
  keep the refactor scoped to one architectural concern.
- Branches: `<user>/<stack>/<part>`, where `<user>` is whoever the agent is working for
  (for example `bruno/pwa-fix/icons`, `austin/billing/schema`). Derive it from the local
  git identity, never hardcode.
- A stack plan that grows to 5+ PRs: stop, present the intended breakdown, and get a nod
  before writing more code.
- Conventional Commits and the repo's PR body conventions apply as usual.

## Landing in dev

The gate is every check green — pr.yml jobs (Build monorepo, Lint, Typechecks, unit
tests, all four e2e shards, migration checks), the Graphite AI review, and Socket
Security:

```bash
gh pr checks <number>
```

### Reading check results correctly

Three things make a PR's check list look different from "every job ran and passed", and
none of them is a failure:

- **Optimize CI 🚦** is Graphite's stack-aware CI optimizer (`withgraphite/graphite-ci-action`),
  not a path filter. It asks Graphite's API whether this PR needs CI; every substantive
  pr.yml job gates on its `skip == 'false'` output. Which stack positions run CI is
  configured in the Graphite app per repo (a bottom-of-stack count plus a top-of-stack
  toggle), so mid-stack PRs can legitimately show all jobs skipped. Guardrails: it never
  skips when the PR is in the merge queue or merging as a stack, and any API error fails
  open to running CI.
  - Implication: a skip-optimized mid-stack PR is NOT independently validated — the
    top-of-stack run covers it transitively, and `gt merge` re-validates in the queue
    (which never skips). Before landing a stack, require the TOP PR's full CI green; do
    not read skipped mid-stack jobs as either green or red.
- **pr.yml has no `paths-ignore`** — #635 removed it so docs-only PRs in a stack still run
  CI. Every PR gets the full check list; only `push.yml` still ignores `docs/**`.
- **Draft PRs skip the heavy jobs** (build, unit tests, e2e are gated on
  `!github.event.pull_request.draft`) — mark a PR ready for review to get full CI.

- Failing check → hard rule 3. Read the logs and find the cause before anything else.
- Pre-existing failure → hard rule 4. Fix it in a new small PR inserted at the bottom of
  the stack (`gt create` from the stack base, then restack), merged before the rest.
- All green → report the status to the user and ask. Only on an explicit yes:

  ```bash
  gt merge
  ```

  Graphite's queue lands the stack bottom-up with squash merges. If the queue misbehaves,
  fall back to `gh pr merge <bottom-pr> --squash`, wait for GitHub to retarget the next
  PR, and repeat upward.

## Deploying to prod

`main` is production. Deploying means overwriting `main` with `dev` — a direct push, no
PR (the historical dev→main "deploy" PRs are legacy; do not revive them).

1. **Gate check on dev HEAD.** The combined rollup will usually read `failure` because of
   Expo statuses — that is expected. Check the specific contexts:

   ```bash
   gh api repos/reintersect/reintersect/commits/dev/status --jq '.statuses[] | "\(.context): \(.state)"'
   ```

   ```bash
   gh api repos/reintersect/reintersect/commits/dev/check-runs --paginate --jq '.check_runs[] | "\(.name): \(.conclusion)"'
   ```

   | Context | Kind | Required |
   | --- | --- | --- |
   | `Vercel – landing` | status | success |
   | `Vercel – dashboard (staging)` | status | success |
   | `Migrate monorepo 🗄️` | check-run | success |
   | `Deploy dashboard 🚀` | check-run | success |
   | `Deploy landing 🚀` | check-run | success |
   | `Deploy memo 🚀` | check-run | success |
   | `Deploy shared 🚀` | check-run | success |
   | `Deploy backend 🚀` | check-run | success |
   | `Deploy worker 🚀` | check-run | success |

   Ignore entirely: `build-dev-client.yaml /*` statuses (Expo — the mobile app is not
   prod-ready), any Railway context (unused; deploys run from Docker images), and
   Dependabot noise.

2. **Divergence check.** Never lease-push over commits you cannot account for:

   ```bash
   git fetch origin dev main && git log --oneline origin/dev..origin/main
   ```

   Any output → stop and surface it to the user before going further.

3. **Ask the user.** Hard rule 2. Only on explicit approval:

   ```bash
   git push origin origin/dev:main --force-with-lease
   ```

   **Push `origin/dev`, never the bare `dev`.** A refspec's left side is resolved locally,
   so `git push origin dev:main` ships whatever the *local* `dev` branch points at. In a
   worktree used for stacked branches, local `dev` is usually stale — it is never checked
   out, so nothing updates it, and `git fetch` only moves `origin/dev`. It can be many
   commits behind, and `--force-with-lease` will not catch this: the lease guards the
   remote `main` against unexpected *other* writers, not against you pushing the wrong
   source ref. The result is a silent production rollback that looks like a successful
   deploy.

   Confirm the ref you are about to ship is the one you gated on:

   ```bash
   git rev-parse --short origin/dev main
   ```

   `origin/dev` must equal the SHA whose checks you verified in step 1. If a local `dev`
   exists and differs, ignore it — do not "fix" it by pushing local `dev`.

   Immediately after pushing, assert the deploy actually points where you meant:

   ```bash
   git fetch origin main --quiet && git rev-parse origin/main origin/dev
   ```

   The two SHAs must match. If they do not, you have rolled production back: re-push with
   the correct ref at once, then check `gh run list --branch main` for a workflow run on
   the wrong SHA — if one started, the bad code deployed and needs to be reported, not
   just corrected.

4. **Verify.** The deploy is done only when both are clean:
   - push.yml on `main`: migration plus dashboard, landing, memo, shared, backend, and worker
     deployment jobs green — `gh run watch` the triggered run. Check the run's `headSha` matches
     the SHA you intended to ship before reading its result.
   - Axiom monitors: run a `checkMonitors` pass via the Axiom MCP and report anything
     firing.
