import type { ReintersectApiPrincipal } from "@reintersect/api";
import type { MentionOccurrence } from "./types";
import {
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiMentionUnavailableError,
} from "@reintersect/api/errors";
import { Effect, HashMap, Match, Option } from "effect";
import { loadDocumentMentionLookups } from "./documentMentionLookups";
import { reintersectApiErrorFields } from "./errors";

const key = (occurrence: MentionOccurrence) =>
  Match.value(occurrence).pipe(
    Match.when({ reference: "id" }, ({ id, type }) => `${type}:id:${id}`),
    Match.when({ reference: "slug" }, ({ slug }) => `circle:slug:${slug}`),
    Match.exhaustive,
  );

const unavailableMention = Effect.fn("reintersectApi.document.unavailableMention")(
  (occurrence: MentionOccurrence) =>
    Match.value(occurrence).pipe(
      Match.when({ reference: "id" }, ({ id, path, type }) =>
        Effect.fail(
          new ReintersectApiMentionUnavailableError({
            ...reintersectApiErrorFields("A mention does not exist or is not accessible.", path),
            mentionId: id,
            mentionType: type,
          }),
        ),
      ),
      Match.when({ reference: "slug" }, ({ path, slug }) =>
        Effect.fail(
          new ReintersectApiCircleMentionUnavailableError({
            ...reintersectApiErrorFields("A circle mention does not exist or is not accessible.", [
              ...path,
              "attrs",
              "slug",
            ]),
            slug,
          }),
        ),
      ),
      Match.exhaustive,
    ),
);

export const resolveDocumentMentions = Effect.fn("reintersectApi.document.resolveMentions")(
  function* (occurrences: ReadonlyArray<MentionOccurrence>, principal: ReintersectApiPrincipal) {
    const lookups = yield* loadDocumentMentionLookups(occurrences, principal);

    const entries = yield* Effect.forEach(occurrences, (occurrence) => {
      const metadata = Match.value(occurrence).pipe(
        Match.when({ reference: "slug" }, ({ slug }) => HashMap.get(lookups.circlesBySlug, slug)),
        Match.when({ reference: "id", type: "person" }, ({ id }) =>
          HashMap.get(lookups.people, id),
        ),
        Match.when({ reference: "id", type: "circle" }, ({ id }) =>
          HashMap.get(lookups.circlesById, id),
        ),
        Match.when({ reference: "id", type: "conversation" }, ({ id }) =>
          HashMap.get(lookups.conversations, id),
        ),
        Match.exhaustive,
      );

      return Option.match(metadata, {
        onNone: () => unavailableMention(occurrence),
        onSome: (value) => Effect.succeed([key(occurrence), value] as const),
      });
    });

    return HashMap.fromIterable(entries);
  },
);
