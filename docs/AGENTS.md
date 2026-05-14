# Documentation project instructions

## About this project

- This is the internal Reintersect engineering handbook built with Mintlify.
- Pages are MDX files with YAML frontmatter.
- Configuration and navigation live in `docs.json`.
- Run `mint dev` to preview locally.
- Run `mint validate` and `mint broken-links` before shipping substantial docs changes when the CLI is available.

## Terminology

- Use "workspace" for organizations visible to users.
- Use "circle" for user-facing teams when describing product behavior.
- Use "team" when referring to database models, backend helpers, or package/API identifiers that use `team`.
- Use "member" for a workspace member and "user" for an auth identity.

## Style preferences

- Use active voice and direct internal engineering language.
- Keep sentences concise.
- Use sentence case for headings.
- Use code formatting for file names, commands, paths, symbols, package names, and code references.
- Prefer tables for reference material and steps for procedures.

## Reintersect maintenance rule

- Update these docs whenever package exports, public entrypoints, app architecture, build/deploy workflows, testing flows, or onboarding-relevant patterns change.
- Capture non-obvious implementation details in the relevant docs page instead of leaving them only in conversation context.
- Package export changes must update the corresponding page under `docs/packages/`.
