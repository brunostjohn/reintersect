import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getVoiceMemoNodes } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, pipe } from "effect";

export interface MemoOutsidePersonsOptions {
  readonly organizationId: string;
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
}

export const memoOutsidePersons = Effect.fn("memory.memoOutsidePersons")(function* ({
  organizationId,
  documents,
}: MemoOutsidePersonsOptions) {
  const db = yield* PrismaService;

  const fileUploadIds = Array.dedupe(Array.map(getVoiceMemoNodes(...documents), ({ id }) => id));

  if (!Array.isNonEmptyReadonlyArray(fileUploadIds)) return [];

  const speakers = yield* db.voiceMemoSpeaker.findMany({
    where: {
      memo: { organizationId, fileUploadId: { in: fileUploadIds } },
      resolution: { in: ["auto", "confirmed", "labeled"] },
      person: { kind: "external" },
    },
    select: { person: { select: { id: true, name: true, mergedIntoId: true } } },
  });

  return pipe(
    Array.filterMap(speakers, ({ person }) => Option.fromNullable(person)),
    Array.map(({ id, name, mergedIntoId }) => ({ name, personId: mergedIntoId ?? id })),
    Array.dedupeWith((left, right) => left.personId === right.personId),
  );
});
