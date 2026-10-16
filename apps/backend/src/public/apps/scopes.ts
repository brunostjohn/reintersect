import type { ReintersectAppScopeSchema } from "@reintersect/api/apps";
import { ReintersectAppScopeMissingError } from "@reintersect/api/apps";
import { Array, Effect } from "effect";
import { reintersectApiErrorFields } from "#public/errors";

interface ScopedPrincipal {
  readonly scopes: ReadonlyArray<string>;
}

export const requireAppScope = (
  principal: ScopedPrincipal,
  scope: typeof ReintersectAppScopeSchema.Type,
) =>
  Effect.if(Array.contains(principal.scopes, scope), {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectAppScopeMissingError({
          ...reintersectApiErrorFields(`This request needs the ${scope} scope.`),
          scope,
        }),
      ),
  });
