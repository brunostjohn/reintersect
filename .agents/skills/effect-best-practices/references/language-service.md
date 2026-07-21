# Effect Language Service

The workspace pins `@effect/language-service` in `pnpm-workspace.yaml` and enables it in
Effect-heavy project `tsconfig` files. Do not install a second copy or use `@latest`.

## Editor setup

- Use the repository's workspace TypeScript version.
- Keep the plugin entry after other TypeScript plugins:

```jsonc
{
  "compilerOptions": {
    "plugins": [{ "name": "@effect/language-service" }]
  }
}
```

- Preserve project-specific diagnostic options when editing an existing config.

## What to act on

The current plugin reports, among other things:

- floating Effects;
- incorrect `yield*` usage;
- missing or leaked requirements;
- unnecessary `Effect.gen` and `pipe` wrappers;
- nested or call-site `Effect.provide` anti-patterns;
- catches on effects that cannot fail;
- unsafe catch return types in `tryPromise`/`tryMapPromise`;
- Effect runtime calls from inside Effects;
- incorrect `Self` types on services and tagged schemas;
- service dependency and accessor problems;
- multiple Effect versions.

Treat these as architecture feedback. Do not suppress a diagnostic until you can state why the
reported structure is intentional.

## CLI

The installed package exposes `effect-language-service diagnostics`, `check`, `codegen`, `patch`,
and `unpatch`. Inspect the installed package README and existing repository scripts before using
them. `patch` mutates the installed TypeScript compiler; do not add it to lifecycle scripts or run
it automatically as part of an unrelated change.

Run the normal repository typechecks for TypeScript correctness:

```sh
pnpm --filter <workspace-package> typecheck
pnpm --filter <workspace-package> typecheck:ci
```

Run both variants when declaration or compiler behavior could differ.

The TypeScript CLI does not run language-service plugin diagnostics unless its compiler has been
patched. For Effect-heavy changes, also invoke the installed CLI directly without mutating the
compiler:

```sh
pnpm --filter <workspace-package> exec effect-language-service diagnostics \
  --project ./tsconfig.json
pnpm --filter <workspace-package> exec effect-language-service diagnostics \
  --project ./tsconfig.json --file ./src/path/to/file.ts
```

Use `--project` for a package-wide pass and combine `--project` with `--file` for a focused pass;
`--file` alone may resolve no project and check zero files. Confirm the summary reports at least one
checked file. Treat diagnostics as additional Effect architecture validation, not as a replacement
for `typecheck` or `typecheck:ci`.
