import type { ReintersectReferenceTarget } from "#schema/externalReferences/reintersect";
import type { ReintersectReferenceDetails } from "#schema/externalReferences/reintersectDetails";
import { Effect, Option, pipe } from "effect";
import { REINTERSECT_REFERENCE_LABELS } from "#schema/connectorResources";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";

export const TEXT_LIMIT = 512;

export const bounded = (value: string, limit = TEXT_LIMIT) => value.slice(0, limit);

export const nonEmpty = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.map((text) => text.trim()),
    Option.filter((text) => text.length > 0),
  );

export const restrictedDetails = ({ identifier, kind, url }: ReintersectReferenceTarget) =>
  ({
    provider: "reintersect",
    kind,
    access: "restricted",
    identifier,
    url,
    title: REINTERSECT_REFERENCE_LABELS[kind],
    description: null,
  }) satisfies ReintersectReferenceDetails;

export const presentOr = <A, E, R>(row: Effect.Effect<A | null, E, R>, message: string) =>
  row.pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new ExternalReferenceNotFound({ message })),
    ),
  );
