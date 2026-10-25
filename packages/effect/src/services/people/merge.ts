import type { VoiceResolution } from "@reintersect/database/generatedClient";
import type { MergePersonsOptions, MergePersonsResult } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { Voiceprints } from "#services/voiceprints/index";
import { queryRows } from "#services/voiceprints/sql";
import { PersonMergeConflict, PersonNotFound } from "./errors";
import { resolvePerson } from "./identity";
import { mergeConflictOf } from "./rules";
import {
  LockedPersonRows,
  lockPersonsSql,
  repointExternalWaitsSql,
  repointPromiseCounterpartsSql,
} from "./sql";

const MERGE_TRANSACTION_TIMEOUT_MS = 30_000;

const ACCEPTED_VOICE_RESOLUTIONS: ReadonlyArray<VoiceResolution> = ["auto", "confirmed", "labeled"];

interface RepointPersonOptions {
  readonly sourceId: string;
  readonly target: { readonly id: string; readonly memberId: string | null };
}

const repointPerson = Effect.fn("Persons.repoint")(function* ({
  sourceId,
  target,
}: RepointPersonOptions) {
  const db = yield* PrismaService;

  const calls = yield* db.callParticipant.findMany({
    where: { personId: sourceId },
    select: { callId: true },
    distinct: ["callId"],
  });
  const memos = yield* db.voiceMemoSpeaker.findMany({
    where: { personId: sourceId },
    select: { memoId: true },
    distinct: ["memoId"],
  });
  const repoint = { where: { personId: sourceId }, data: { personId: target.id } };
  const pair = { sourceId, targetId: target.id };

  yield* db.voiceprint.updateMany(repoint);
  yield* db.voiceMemoSpeaker.updateMany(repoint);
  yield* db.callParticipant.updateMany({
    where: {
      personId: sourceId,
      kind: "voice",
      voiceResolution: { in: [...ACCEPTED_VOICE_RESOLUTIONS] },
    },
    data: { personId: target.id, memberId: target.memberId },
  });
  yield* db.callParticipant.updateMany(repoint);
  yield* db.$executeRaw(repointExternalWaitsSql(pair));
  yield* db.conversationExternalWait.deleteMany({ where: { personId: sourceId } });
  yield* db.personPromise.updateMany(repoint);
  yield* db.$executeRaw(repointPromiseCounterpartsSql(pair));
  yield* db.memberPromisePersonCounterpart.deleteMany({ where: { personId: sourceId } });
  yield* db.agentMemoryEntity.updateMany(repoint);
  yield* db.actor.updateMany(repoint);
  yield* db.callCounterpartContact.updateMany(repoint);
  yield* db.callLiveItem.updateMany({
    where: { addresseePersonId: sourceId },
    data: { addresseePersonId: target.id },
  });
  yield* db.personMergeSuggestion.deleteMany({
    where: { OR: [{ personAId: sourceId }, { personBId: sourceId }] },
  });
  yield* db.person.updateMany({
    where: { mergedIntoId: sourceId },
    data: { mergedIntoId: target.id },
  });
  yield* db.person.update({ where: { id: sourceId }, data: { mergedIntoId: target.id } });

  const affectedCallIds = Array.map(calls, ({ callId }) => callId);
  const affectedMemoIds = Array.map(memos, ({ memoId }) => memoId);

  yield* db.call.updateMany({
    where: { id: { in: affectedCallIds } },
    data: { speakerRevision: { increment: 1 } },
  });
  yield* db.voiceMemo.updateMany({
    where: { id: { in: affectedMemoIds } },
    data: { speakerRevision: { increment: 1 } },
  });

  return { affectedCallIds, affectedMemoIds };
});

export const mergePersons = Effect.fn("Persons.merge")(function* ({
  organizationId,
  sourceId,
  targetId,
  mergedById,
}: MergePersonsOptions) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  yield* Effect.annotateCurrentSpan({
    "person.source_id": sourceId,
    "person.target_id": targetId,
    "member.id": mergedById,
  });

  const root = yield* resolvePerson(targetId);
  const sourceRoot = yield* resolvePerson(sourceId);

  if (root.id === sourceId) {
    return {
      rootId: root.id,
      affectedCallIds: [],
      affectedMemoIds: [],
    } satisfies MergePersonsResult;
  }

  const result = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* queryRows(LockedPersonRows, lockPersonsSql([sourceId, root.id]));
      const inWorkspace = (id: string) =>
        Option.match(
          Array.findFirst(locked, (row) => row.id === id && row.organizationId === organizationId),
          {
            onNone: () =>
              Effect.fail(new PersonNotFound({ personId: id, message: "Person not found" })),
            onSome: Effect.succeed,
          },
        );
      const source = yield* inWorkspace(sourceId);
      const target = yield* inWorkspace(root.id);

      yield* Option.match(mergeConflictOf({ source, target, sourceRootId: sourceRoot.id }), {
        onNone: () => Effect.void,
        onSome: (reason) =>
          Effect.fail(
            new PersonMergeConflict({
              sourceId,
              targetId: target.id,
              reason,
              message: "These people can't be merged",
            }),
          ),
      });

      const affected = yield* repointPerson({ sourceId, target });

      return { rootId: target.id, ...affected } satisfies MergePersonsResult;
    }),
    { timeout: MERGE_TRANSACTION_TIMEOUT_MS },
  );
  const versions = yield* db.voiceprint.findMany({
    where: { personId: result.rootId },
    select: { model: true, modelVersion: true },
    distinct: ["model", "modelVersion"],
  });

  yield* Effect.forEach(
    versions,
    (version) => voiceprints.enforceCaps({ personId: result.rootId, ...version }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "person.root_id": result.rootId,
    "person.affected_calls": result.affectedCallIds.length,
    "person.affected_memos": result.affectedMemoIds.length,
  });

  return result;
});
