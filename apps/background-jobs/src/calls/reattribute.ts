import type { CallTranscriptOptions } from "./reattributeWaits.ts";
import { AgentMemory } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { settlePersonPromiseNudges } from "#activity/personPromiseNudges";
import { invalidateSharedPublicRecap } from "#calls/publicRecapInvalidation";
import {
  type CallRerunOptions,
  scheduleCallReruns,
  scheduleSummaryRefresh,
  summaryPeopleChanged,
} from "#calls/summaryRefresh";
import { recordMissingCallExternalWaits } from "#circleChat/callTopics/externalWaits";
import { refreshCallSummaryCards } from "#connect/calls/summaryCards";
import { externalPersonOf } from "#dmExtras/promises/callExternals";
import { probableCredit } from "#dmExtras/promises/probable";
import { refreshProfilesPromptly } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";
import { followCallExternalWaits, refreshAskAddressees, turnSpeakers } from "./reattributeWaits.ts";

export interface ReattributeCallOptions {
  readonly callId: string;
  readonly speakerRevision: number;
}

export const promiseTurnSeq = (sourceKey: string) =>
  pipe(
    Option.liftPredicate(
      sourceKey.split(":"),
      (parts) => (parts.length === 3 || parts.length === 4) && parts[0] === "call",
    ),
    Option.flatMap((parts) => Array.get(parts, 2)),
    Option.map(Number),
    Option.filter(Number.isInteger),
  );

const withdrawMisattributedPromises = Effect.fn("calls.reattribute.withdrawPromises")(function* ({
  callId,
  transcriptVersion,
}: CallTranscriptOptions) {
  const db = yield* PrismaService;

  const open = yield* db.memberPromise.findMany({
    where: { callId, source: "call", status: "open", statusChangedById: null },
    select: { id: true, ownerMemberId: true, sourceKey: true },
  });
  const speakerOf = yield* turnSpeakers({
    callId,
    transcriptVersion,
    seqs: Array.getSomes(Array.map(open, ({ sourceKey }) => promiseTurnSeq(sourceKey))),
  });
  const stale = Array.filter(open, ({ ownerMemberId, sourceKey }) =>
    pipe(
      promiseTurnSeq(sourceKey),
      Option.flatMap((seq) => HashMap.get(speakerOf, seq)),
      Option.exists(({ memberId }) => memberId !== ownerMemberId),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(stale)) return 0;

  const deleted = yield* db.memberPromise.deleteMany({
    where: {
      id: { in: Array.map(stale, ({ id }) => id) },
      status: "open",
      statusChangedById: null,
    },
  });

  return deleted.count;
});

const withdrawMisattributedPersonPromises = Effect.fn("calls.reattribute.withdrawPersonPromises")(
  function* ({ callId, transcriptVersion }: CallTranscriptOptions) {
    const db = yield* PrismaService;

    const open = yield* db.personPromise.findMany({
      where: { callId, source: "call", status: "open", resolvedById: null },
      select: { id: true, personId: true, sourceKey: true },
    });
    const speakerOf = yield* turnSpeakers({
      callId,
      transcriptVersion,
      seqs: Array.getSomes(Array.map(open, ({ sourceKey }) => promiseTurnSeq(sourceKey))),
    });
    const stale = Array.filter(open, ({ personId, sourceKey }) =>
      pipe(
        promiseTurnSeq(sourceKey),
        Option.flatMap((seq) => HashMap.get(speakerOf, seq)),
        Option.exists((speaker) => speaker.personId !== personId),
      ),
    );

    if (!Array.isNonEmptyReadonlyArray(stale)) return 0;

    const deleted = yield* db.personPromise.deleteMany({
      where: { id: { in: Array.map(stale, ({ id }) => id) }, status: "open", resolvedById: null },
    });

    yield* settlePersonPromiseNudges(Array.map(stale, ({ id }) => ({ id, callId, postId: null })));

    return deleted.count;
  },
);

const reflagCallPromises = Effect.fn("calls.reattribute.reflagPromises")(function* ({
  callId,
  transcriptVersion,
}: CallTranscriptOptions) {
  const db = yield* PrismaService;

  const participants = yield* db.callParticipant.findMany({
    where: { callId },
    select: {
      id: true,
      memberId: true,
      personId: true,
      voiceResolution: true,
      person: { select: { kind: true, mergedIntoId: true, memberId: true } },
    },
  });
  const members = yield* db.memberPromise.findMany({
    where: { callId, source: "call", status: "open" },
    select: { id: true, ownerMemberId: true, sourceKey: true, probable: true },
  });
  const persons = yield* db.personPromise.findMany({
    where: { callId, source: "call", status: "open" },
    select: { id: true, personId: true, sourceKey: true, probable: true },
  });
  const speakerOf = yield* turnSpeakers({
    callId,
    transcriptVersion,
    seqs: Array.getSomes(
      Array.map([...members, ...persons], ({ sourceKey }) => promiseTurnSeq(sourceKey)),
    ),
  });

  const citedSpeakerOf = (sourceKey: string) =>
    pipe(
      promiseTurnSeq(sourceKey),
      Option.flatMap((seq) => HashMap.get(speakerOf, seq)),
      Option.map(({ participantId }) => participantId),
    );
  const memberFlips = Array.filter(
    members,
    ({ ownerMemberId, sourceKey, probable }) =>
      probable !==
      probableCredit({
        credited: Array.filter(
          participants,
          ({ memberId, person }) => (memberId ?? person?.memberId) === ownerMemberId,
        ),
        citedSpeakerId: citedSpeakerOf(sourceKey),
      }),
  );
  const personFlips = Array.filter(
    persons,
    ({ personId, sourceKey, probable }) =>
      probable !==
      probableCredit({
        credited: Array.filter(participants, (participant) =>
          Option.contains(externalPersonOf(participant), personId),
        ),
        citedSpeakerId: citedSpeakerOf(sourceKey),
      }),
  );

  yield* Effect.forEach(
    memberFlips,
    ({ id, probable }) =>
      db.memberPromise.updateMany({ where: { id, status: "open" }, data: { probable: !probable } }),
    { discard: true },
  );
  yield* Effect.forEach(
    personFlips,
    ({ id, probable }) =>
      db.personPromise.updateMany({ where: { id, status: "open" }, data: { probable: !probable } }),
    { discard: true },
  );

  return memberFlips.length + personFlips.length;
});

interface RetractCallMemoriesOptions {
  readonly callId: string;
  readonly organizationId: string;
}

const retractExtractedCallMemories = Effect.fn("calls.reattribute.retractMemories")(function* ({
  callId,
  organizationId,
}: RetractCallMemoriesOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  const extracted = yield* db.agentMemory.findMany({
    where: {
      organizationId,
      extractionVersion: { not: null },
      provenance: { some: { sourceKind: "call", callId } },
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
    select: { id: true },
  });

  if (!Array.isNonEmptyReadonlyArray(extracted)) return 0;

  const { retracted, touchedScopes } = yield* agentMemory.retractMemories({
    organizationId,
    memoryIds: Array.map(extracted, ({ id }) => id),
  });

  yield* Effect.forEach(retracted, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 4,
    discard: true,
  });
  yield* refreshProfilesPromptly(touchedScopes);

  return retracted.length;
});

interface RerenderCallSummaryOptions extends CallRerunOptions {
  readonly postId: string | null;
}

const rerenderCallSummary = Effect.fn("calls.reattribute.rerenderSummary")(function* ({
  postId,
  ...rerun
}: RerenderCallSummaryOptions) {
  yield* scheduleCallReruns(rerun);
  yield* invalidateSharedPublicRecap(rerun.callId);
  yield* Effect.transposeMapOption(Option.fromNullable(postId), (root) =>
    refreshCallSummaryCards({ callId: rerun.callId, postId: root }),
  );
});

export const reattributeCall = Effect.fn("calls.reattribute")(function* ({
  callId,
  speakerRevision,
}: ReattributeCallOptions) {
  const db = yield* PrismaService;
  const searchSync = yield* SearchSyncScheduler;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      organizationId: true,
      postId: true,
      processingStatus: true,
      transcriptVersion: true,
      summaryTranscriptVersion: true,
      summary: true,
    },
  });

  if (call === null) return;

  const transcript = { callId, transcriptVersion: call.transcriptVersion };
  const asks = yield* refreshAskAddressees(callId);

  yield* searchSync.scheduleCallTranscriptSync(transcript);

  if (call.summaryTranscriptVersion !== call.transcriptVersion) {
    return yield* Effect.logInfo("Left re-attribution to the call's summary run", { callId });
  }

  const peopleChanged = yield* summaryPeopleChanged({
    callId,
    summary: call.processingStatus === "ready" ? call.summary : null,
  });
  const retracted = yield* retractExtractedCallMemories({
    callId,
    organizationId: call.organizationId,
  });
  const withdrawn = yield* withdrawMisattributedPromises(transcript);
  const withdrawnPersonPromises = yield* withdrawMisattributedPersonPromises(transcript);
  const reflaggedPromises = yield* reflagCallPromises(transcript);
  const waits = yield* followCallExternalWaits({ ...transcript, asks });

  yield* recordMissingCallExternalWaits(transcript);
  yield* Effect.if(peopleChanged, {
    onTrue: () => scheduleSummaryRefresh(callId),
    onFalse: () => rerenderCallSummary({ ...transcript, speakerRevision, postId: call.postId }),
  });
  yield* Effect.annotateCurrentSpan({
    "call.reattribute.summary_refresh": peopleChanged,
    "call.reattribute.retracted_memories": retracted,
    "call.reattribute.withdrawn_promises": withdrawn,
    "call.reattribute.withdrawn_person_promises": withdrawnPersonPromises,
    "call.reattribute.moved_external_waits": waits.moved,
    "call.reattribute.withdrawn_external_waits": waits.retracted,
    "call.reattribute.reflagged_external_waits": waits.reflagged,
    "call.reattribute.reflagged_promises": reflaggedPromises,
  });
});
