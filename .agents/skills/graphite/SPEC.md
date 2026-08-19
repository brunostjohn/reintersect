# Graphite Skill Specification

## Intent

Provide safe, repository-specific Graphite mechanics without duplicating or weakening `pr-flow`.

## Scope

In scope: stack inspection, tracking, navigation, restacking, and scoped submission.

Out of scope: merge approval, deployment, PR-size policy, direct Git history rewriting, and branch
deletion.

## Runtime contract

- Inspect topology and worktree state before mutation.
- Never assume `main` is an ordinary stack base.
- Load `pr-flow` for PR authoring, submission, merge, or deployment policy.
- Keep submission scope no broader than the user's authorization.

## Validation

- Run the repository skill validator.
- Check that examples contain no routine reset, stash, direct rebase, forced deletion, or `main`
  tracking workflow.
- Compare command guidance with the installed Graphite CLI before adding new flags.

## Maintenance

Update this skill when Graphite command syntax or repository PR policy changes. Keep policy in
`pr-flow`; link to it instead of copying it here.
