import type { ComponentElement } from "#ast";
import type { ErrorPath, RenderState } from "#internal/types";
import type { ReintersectChild } from "#types";
import { Effect, Match, Predicate } from "effect";
import { ReintersectDocumentComponentError } from "#internal/componentErrors";
import { errorFields } from "#internal/errorFields";

const MAX_COMPONENT_DEPTH = 512;

interface ComponentErrorOptions {
  readonly cause?: unknown;
  readonly element: ComponentElement;
  readonly path: ErrorPath;
  readonly reason: ReintersectDocumentComponentError["reason"];
}

const componentMessage = (component: string, reason: ComponentErrorOptions["reason"]) =>
  Match.value(reason).pipe(
    Match.when(
      "depth-exceeded",
      () => `Component "${component}" is nested more than ${MAX_COMPONENT_DEPTH} levels deep.`,
    ),
    Match.when(
      "effect-unsupported",
      () => `Component "${component}" returned an Effect outside the Effect entrypoint.`,
    ),
    Match.when("failed", () => `Component "${component}" failed.`),
    Match.when("rejected", () => `Component "${component}" rejected.`),
    Match.when("threw", () => `Component "${component}" threw.`),
    Match.exhaustive,
  );

const componentError = ({ cause, element, path, reason }: ComponentErrorOptions) =>
  new ReintersectDocumentComponentError({
    ...errorFields(componentMessage(element.name, reason), path),
    ...(cause === undefined ? {} : { cause }),
    component: element.name,
    reason,
  });

export const renderComponent = Effect.fn("@reintersect/jsx/renderComponent")(function* (
  element: ComponentElement,
  state: RenderState,
  path: ErrorPath,
) {
  if (state.activeContainers.length > MAX_COMPONENT_DEPTH) {
    return yield* componentError({ element, path, reason: "depth-exceeded" });
  }

  const result = yield* Effect.try({
    catch: (cause) => componentError({ cause, element, path, reason: "threw" }),
    try: () => element.type(element.properties as never),
  });
  if (Effect.isEffect(result)) {
    if (state.family === "async") {
      return yield* componentError({ element, path, reason: "effect-unsupported" });
    }
    return yield* (result as Effect.Effect<ReintersectChild, unknown>).pipe(
      Effect.mapError((cause) => componentError({ cause, element, path, reason: "failed" })),
    );
  }
  if (Predicate.isPromiseLike(result)) {
    return yield* Effect.tryPromise({
      catch: (cause) => componentError({ cause, element, path, reason: "rejected" }),
      try: () => result,
    });
  }
  return result;
});
