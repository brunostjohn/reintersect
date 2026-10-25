import type { Person } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { centroid, VOICE_THRESHOLDS } from "@reintersect/voice";
import { Array, Effect, Option, pipe } from "effect";
import { Voiceprints } from "#services/voiceprints/index";
import { queryRows } from "#services/voiceprints/sql";
import { resolvePerson } from "./identity";
import { canBeMerged, nameSuggestionOf, strongestPerPerson } from "./rules";
import { NameCandidateRows, nameCandidatesSql, upsertSuggestionsSql } from "./sql";

export const VOICE_SUGGESTIONS_MAX = 10;

const voiceSuggestions = Effect.fn("Persons.voiceSuggestions")(function* (person: Person) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const versions = yield* db.voiceprint.findMany({
    where: { personId: person.id },
    select: { model: true, modelVersion: true },
    distinct: ["model", "modelVersion"],
  });
  const matches = yield* Effect.forEach(versions, (version) =>
    voiceprints
      .loadCandidates({
        organizationId: person.organizationId,
        personIds: [person.id],
        ...version,
      })
      .pipe(
        Effect.flatMap((candidates) =>
          Option.match(Array.head(candidates), {
            onNone: () => Effect.succeed([]),
            onSome: ({ samples }) =>
              voiceprints.searchWorkspace({
                organizationId: person.organizationId,
                embedding: centroid(samples),
                limit: VOICE_SUGGESTIONS_MAX + 1,
                ...version,
              }),
          }),
        ),
      ),
  );
  const close = pipe(
    Array.flatten(matches),
    Array.filter(
      ({ personId, similarity }) =>
        personId !== person.id && similarity >= VOICE_THRESHOLDS.mergeSuggest.accept,
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(close)) return [];

  const live = yield* db.person.findMany({
    where: { id: { in: Array.map(close, ({ personId }) => personId) }, mergedIntoId: null },
    select: { id: true, kind: true },
  });

  return Array.filterMap(close, ({ personId, similarity }) =>
    pipe(
      Array.findFirst(live, ({ id }) => id === personId),
      Option.filter(({ kind }) => canBeMerged(person.kind, kind)),
      Option.map(() => ({ personId, reason: "voice" as const, score: similarity })),
    ),
  );
});

export const suggestMerges = Effect.fn("Persons.suggestMerges")(function* (personId: string) {
  const db = yield* PrismaService;

  const person = yield* resolvePerson(personId);
  const named = yield* Effect.if(person.normalizedName === "", {
    onTrue: () => Effect.succeed([]),
    onFalse: () =>
      queryRows(
        NameCandidateRows,
        nameCandidatesSql({
          organizationId: person.organizationId,
          personId: person.id,
          normalizedName: person.normalizedName,
        }),
      ),
  });
  const byVoice = yield* voiceSuggestions(person);
  const candidates = strongestPerPerson([
    ...Array.filterMap(named, (candidate) => nameSuggestionOf(person, candidate)),
    ...byVoice,
  ]);

  yield* Effect.annotateCurrentSpan({
    "person.id": person.id,
    "person.suggestions": candidates.length,
  });

  if (!Array.isNonEmptyReadonlyArray(candidates)) return candidates;

  yield* db.$executeRaw(
    upsertSuggestionsSql({
      organizationId: person.organizationId,
      personId: person.id,
      candidates,
    }),
  );

  return candidates;
});
