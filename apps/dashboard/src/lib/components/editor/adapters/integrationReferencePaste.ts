import type { IntegrationInstalledApps } from "./integrationApps.svelte";
import { setIntegrationReferencePasteAdapter } from "@reintersect/tiptap-svelte";
import { Array, Effect, Option } from "effect";
import { ReintersectClientRuntime } from "$lib/effect";
import { resolveIntegrationPlacement } from "./integrationReferenceResolve";

export const provideIntegrationReferencePaste = (
  installed: Pick<IntegrationInstalledApps, "apps">,
) =>
  setIntegrationReferencePasteAdapter({
    get claimable() {
      return Array.some(installed.apps, ({ manifest }) =>
        Option.exists(manifest, ({ references }) => Array.isNonEmptyReadonlyArray(references)),
      );
    },
    claim: ({ url, target }) =>
      ReintersectClientRuntime.runPromise(
        resolveIntegrationPlacement({ url, target, source: "paste" }).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.catchAll((error) =>
            Effect.logWarning("Checking a pasted link against installed apps failed", {
              error,
            }).pipe(Effect.as(undefined)),
          ),
        ),
      ),
  });
