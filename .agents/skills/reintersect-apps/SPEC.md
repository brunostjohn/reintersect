# Reintersect Apps Specification

## Intent

Give agents working on the apps platform one map of where each part lives, which contracts bind
it, and which rules (reach, deliveries, tokens, secrets, approvals, migrations) must hold, so
changes stay consistent across the contract, backend, worker, runtime, editor and dashboard.

## Scope

In scope: app registry, installs and consent, deliveries and the dev relay, the reach rule, app
blocks and references, app events, `/v0` app endpoints, the hosted runtime, deploy tokens and the
GitHub Action, agent app and MCP tools, approvals, MCP connectors, the agent app builder, and the
app schema and migration workflow.

Out of scope: the SDK's customer API shape, JSX authoring and package publication
(`reintersect-api-sdk`), generic Zero, Svelte, Effect and analytics rules (their own skills).

## Runtime Contract

- Route to the architecture page for the touched area before editing.
- Treat `@reintersect/api/apps` as the wire contract.
- Enforce reach, scope, token, secret, block-tree, read-only action and approval rules.
- Follow the schema and migration steps for any data change.
- Verify narrowly first and update customer and internal docs together.

## Source And Evidence Model

Sources are the code under the paths in the skill's map, `docs/architecture/apps-platform.mdx` and
its sibling pages, `docs/packages/*` for the touched packages, and `docs-public/`. When the skill and
code disagree, the code wins and the skill is updated. No customer data, tokens or secrets belong
in the skill.

## Validation

- Validate structure with the repository skill validator.
- Re-check the map's paths and the traps list when the platform's layout or known gaps change
  (for example when app-declared MCP servers are wired, remove that trap).

## Known Limitations

The skill summarizes; the architecture pages hold the detail. It does not cover operations runbooks
for Cloudflare or deploy secrets.
