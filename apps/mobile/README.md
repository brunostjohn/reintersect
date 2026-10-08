# Reintersect mobile

This is the Expo Router app in the Reintersect pnpm monorepo. The maintained architecture, route map, environment behavior, and acceptance checks live in [Mobile app](../../docs/apps/mobile.mdx).

From the repository root, reuse or start the worktree's mobile stack with `pnpm stack start --profile mobile`. Run service-backed commands through `pnpm stack exec --`. For service-free checks, use `pnpm --filter @reintersect/mobile typecheck` and `pnpm --filter @reintersect/mobile test`; the iOS Detox scripts are in this package's `package.json`.

Native validation uses an explicitly selected **iOS Simulator**. Do not install or launch the app on a physical device as part of the mobile test workflow.

PR CI exports the iOS bundle and compiles the iOS Simulator release app when the native fingerprint changes, without backend services. Releases are described in [Mobile release](../../docs/operations/mobile-eas.mdx). Run the full Detox suite locally against the worktree stack. Agent chat shows command output, but interactive terminals are excluded from the phone app.
