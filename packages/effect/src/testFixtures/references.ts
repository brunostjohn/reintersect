import { Effect, Layer } from "effect";
import { ExternalReferenceUnavailable } from "#schema/externalReferences/index";
import { ReintersectReferences } from "#services/reintersectReferences/index";
import { WebReferences } from "#services/webReferences/index";

const unavailable = () =>
  Effect.fail(new ExternalReferenceUnavailable({ message: "Reference provider stubbed in tests" }));

export const ReferenceProvidersTestLayer = Layer.mergeAll(
  Layer.succeed(WebReferences, WebReferences.make({ resolve: unavailable })),
  Layer.succeed(ReintersectReferences, ReintersectReferences.make({ resolve: unavailable })),
);
