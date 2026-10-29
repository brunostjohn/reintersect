import type {
  MemoryCircleSource,
  MemoryDedupCandidate,
  MemoryDedupGroup,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryPriorMessageSource,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { MemoryCall } from "#memory/callSelect";
import type { CallSpeaker } from "#memory/callTurns";
import {
  AgentMemory,
  COUNTERPART_TAGS,
  memoryRowScope,
  memoryStatus,
  scopeKey,
} from "@reintersect/agent-memory";
import { formatCallTimestamp } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { arrayIf } from "@reintersect/effect/utils";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { callMirrorRows } from "#memory/callMirror";
import { SEGMENT_SELECT } from "#memory/callSelect";
import {
  callSummaryCitedSeqs,
  callSummaryDedupTexts,
  callSummaryPriorText,
  usableCallSummary,
} from "#memory/callSourceSummary";
import {
  callSpeakers,
  callTurnEntries,
  safeText,
  selectTurnsWithinBudget,
  timelineOrigin,
  UNKNOWN_SPEAKER,
} from "#memory/callTurns";
import {
  existingMemorySources,
  memoryDedupFacts,
  subjectRoleFactCandidates,
} from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor } from "#memory/observedOn";
import { profileFor, UNNAMED_WORKSPACE } from "#memory/scopes";
import { clip, PRIOR_MESSAGE_MAX_CHARS } from "#memory/transcript";
import { connectedCircleIds, connectedCircleScopes } from "#services/connectedCircles";

const CALL_SUMMARY_PRIOR_MAX_CHARS = 2400;
const CALL_CHAT_PRIOR_MAX_CHARS = 1200;
const CIRCLE_HANDLE = "c1";
const MIRROR_GROUP_FACT_INDEX = -1;
const MIRROR_CANDIDATE_SCORE = 1;

const mirrorGroup = (
  rows: Effect.Effect.Success<ReturnType<typeof callMirrorRows>>,
): MemoryDedupGroup => ({
  factIndex: MIRROR_GROUP_FACT_INDEX,
  candidates: pipe(
    rows,
    Array.filterMap((row) =>
      Option.map(
        memoryRowScope(row),
        (scope): MemoryDedupCandidate => ({
          id: row.id,
          text: row.text,
          kind: row.kind,
          scope,
          status: memoryStatus(row),
          contentHash: row.contentHash,
          createdAt: row.createdAt,
          score: MIRROR_CANDIDATE_SCORE,
        }),
      ),
    ),
  ),
});

const counterpartTaggedIds = Effect.fn("memory.callSource.counterpartTagged")(function* (
  memoryIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(memoryIds)) return HashSet.empty<string>();

  const tagged = yield* db.agentMemory.findMany({
    where: { id: { in: [...memoryIds] }, tag: { in: [...COUNTERPART_TAGS] } },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(tagged, ({ id }) => id));
});

type PriorMessageBody = Omit<MemoryPriorMessageSource, "handle">;

const conversationPrior = Effect.fn("memory.callSource.conversationPrior")(function* (
  call: MemoryCall,
  from: string | null,
) {
  const title = yield* convertToMarkdown("title", call.post.title);
  const body = yield* convertToMarkdown("posts", call.post.content);

  return pipe(
    safeText(`${title}\n\n${body}`),
    Option.liftPredicate((text) => text.length > 0),
    Option.map(
      (text): PriorMessageBody => ({
        from,
        role: "person",
        observedOn: call.post.createdAt.toISOString(),
        text: clip(text, PRIOR_MESSAGE_MAX_CHARS),
      }),
    ),
  );
});

interface ChatPriorOptions {
  readonly call: MemoryCall;
  readonly observedOn: string;
  readonly speakerByParticipantId: HashMap.HashMap<string, CallSpeaker>;
}

const decodeStoredChatBody = Schema.decode(Schema.parseJson(JsonContentSchema));

const chatPrior = Effect.fn("memory.callSource.chatPrior")(function* ({
  call,
  observedOn,
  speakerByParticipantId,
}: ChatPriorOptions) {
  const originMs = timelineOrigin(call);
  const lines = yield* Effect.forEach(call.chatMessages, ({ body, createdAt, participantId }) =>
    decodeStoredChatBody(body).pipe(
      Effect.orDie,
      Effect.flatMap((document) => convertToMarkdown("comments", document)),
      Effect.map((markdown) => {
        const name = pipe(
          HashMap.get(speakerByParticipantId, participantId),
          Option.map(({ name: known }) => known),
          Option.getOrElse(() => UNKNOWN_SPEAKER),
        );

        return `[${formatCallTimestamp(createdAt.getTime() - originMs)}] ${name}: ${safeText(markdown)}`;
      }),
    ),
  );

  return Array.match(lines, {
    onEmpty: () => Option.none<PriorMessageBody>(),
    onNonEmpty: (kept) =>
      Option.some<PriorMessageBody>({
        from: null,
        role: "system",
        observedOn,
        text: clip(`Call chat:\n${kept.join("\n")}`, CALL_CHAT_PRIOR_MAX_CHARS),
      }),
  });
});

export interface CallMemorySourceOptions {
  readonly call: MemoryCall;
  readonly currentDate: string;
  readonly transcriptVersion: number;
}

export interface CallMemorySource {
  readonly citedTurns: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly source: MemoryExtractionSource;
  readonly truncated: boolean;
  readonly windowChars: number;
}

export const buildCallMemorySource = Effect.fn("memory.callSource")(function* ({
  call,
  currentDate,
  transcriptVersion,
}: CallMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const summary = usableCallSummary(call, transcriptVersion);

  if (Option.isNone(summary)) return Option.none<CallMemorySource>();

  const segments = yield* db.callTranscriptSegment.findMany({
    where: { callId: call.id, transcriptVersion },
    orderBy: [{ startMs: "asc" }, { seq: "asc" }],
    select: SEGMENT_SELECT,
  });

  if (Array.isEmptyReadonlyArray(segments)) return Option.none<CallMemorySource>();

  const { organizationId } = call;
  const { guests, members } = callSpeakers(
    call,
    HashSet.fromIterable(segments.map(({ participantId }) => participantId)),
  );
  const speakerMemberIds = Array.map(members, ({ memberId }) => memberId);
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: speakerMemberIds,
    handleOffset: members.length,
    organizationId,
  });
  const speakerByParticipantId = HashMap.fromIterable(
    [...members, ...guests].flatMap((speaker) =>
      speaker.participantIds.map((participantId) => [participantId, speaker] as const),
    ),
  );
  const handleByMemberId = HashMap.fromIterable(
    members.map(({ handle, memberId }) => [memberId, handle] as const),
  );
  const window = selectTurnsWithinBudget(
    callTurnEntries({
      call,
      cited: callSummaryCitedSeqs(summary.value),
      segments,
      speakerByParticipantId,
    }),
  );
  const callStartedOn = observedOnFor(
    new Date(timelineOrigin(call)),
    call.createdBy.timeZone ?? undefined,
  );
  const connected = yield* connectedCircleIds([call.teamId]);
  const privateCircle = call.team.visibility === "private";
  const circleScope: MemoryScope = { kind: "circle", organizationId, teamId: call.teamId };
  const granted: ReadonlyArray<MemoryScope> = [
    circleScope,
    ...arrayIf(!privateCircle, { kind: "workspace", organizationId } satisfies MemoryScope),
    ...members.map(({ memberId }): MemoryScope => ({ kind: "member", organizationId, memberId })),
  ];
  const writeScopes = HashSet.has(connected, call.teamId)
    ? connectedCircleScopes(granted, connected)
    : granted;
  const readScopes = Array.filter(writeScopes, (scope) => scope.kind !== "member");
  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const dedupTexts = [
    ...window.entries.filter(({ prioritised }) => prioritised).map(({ text }) => text),
    ...callSummaryDedupTexts(summary.value),
  ];
  const [mirrorRows, groups, subjectRoleFacts] = yield* Effect.all(
    [
      callMirrorRows({ callId: call.id, organizationId, teamId: call.teamId, transcriptVersion }),
      agentMemory.findDedupCandidates({
        facts: memoryDedupFacts(
          dedupTexts.map((text) => ({ context: false, role: "person" as const, text })),
          readScopes,
        ),
        organizationId,
      }),
      subjectRoleFactCandidates({
        memberIds: speakerMemberIds,
        organizationId,
        scopes: readScopes,
      }),
    ],
    { concurrency: 3 },
  );
  const { existingMemories, memoryIds: existingIds } = existingMemorySources(
    [mirrorGroup(mirrorRows), ...groups],
    {
      circleHandles: HashMap.make([call.teamId, CIRCLE_HANDLE]),
      memberHandles: handleByMemberId,
      repositoryHandles: HashMap.empty(),
    },
    subjectRoleFacts,
  );
  const counterpartIds = yield* counterpartTaggedIds(
    Array.map(existingIds, ({ memoryId }) => memoryId),
  );
  const memoryIds = Array.filter(
    existingIds,
    ({ memoryId }) => !HashSet.has(counterpartIds, memoryId),
  );
  const conversation = yield* conversationPrior(
    call,
    Option.getOrNull(HashMap.get(handleByMemberId, call.post.authorId)),
  );
  const chat = yield* chatPrior({ call, observedOn: callStartedOn, speakerByParticipantId });
  const priors = Array.getSomes([
    conversation,
    Option.some<PriorMessageBody>({
      from: null,
      role: "system",
      observedOn: callStartedOn,
      text: clip(callSummaryPriorText(summary.value), CALL_SUMMARY_PRIOR_MAX_CHARS),
    }),
    chat,
  ]);
  const circles: ReadonlyArray<MemoryCircleSource> = [
    {
      handle: CIRCLE_HANDLE,
      name: call.team.name,
      isPrimary: true,
      profile: profileFor(profiles, circleScope),
    },
  ];
  const source: MemoryExtractionSource = {
    mode: {
      personalExtraction: false,
      sourceKind: "call_transcript",
      privateSource: privateCircle,
    },
    currentDate,
    workspace: {
      name: call.team.org.name || UNNAMED_WORKSPACE,
      profile: profileFor(profiles, { kind: "workspace", organizationId }),
    },
    people: [
      ...members.map(
        ({ handle, memberId, name }): MemoryPersonSource => ({
          handle,
          name,
          isOwner: memberId === call.createdById,
        }),
      ),
      ...guests.map(
        ({ handle, name, personId }): MemoryPersonSource => ({
          handle,
          name,
          isOwner: false,
          external: true,
          ...(personId === undefined ? {} : { personId }),
        }),
      ),
    ],
    peopleProfiles: [],
    members: directory.members,
    circles,
    repositories: [],
    existingMemories,
    priorMessages: priors.map(
      (prior, index): MemoryPriorMessageSource => ({ handle: `p${index + 1}`, ...prior }),
    ),
    newMessages: window.entries.map(
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: entry.speakerHandle,
        role: "person",
        observedOn: entry.observedOn,
        context: false,
        evidenceFor: null,
        repositoryHandle: null,
        text: entry.text,
        servingRequestOf: null,
      }),
    ),
    identities: {
      organizationId,
      members: [
        ...members.map(({ handle, memberId }) => ({ handle, memberId })),
        ...directory.memberIdentities,
      ],
      circleIds: [{ handle: CIRCLE_HANDLE, teamId: call.teamId }],
      repositoryIds: [],
      memoryIds,
      messageIds: window.entries.map(
        (entry, index): MemoryMessageIdentity => ({
          handle: `s${index + 1}`,
          kind: "call",
          callId: call.id,
          postId: call.postId,
          transcriptVersion,
          segment: entry.segment,
          authorMemberId: entry.memberId,
        }),
      ),
    },
  };

  return Option.some<CallMemorySource>({
    citedTurns: window.entries.filter(({ prioritised }) => prioritised).length,
    scopes: writeScopes,
    source,
    truncated: window.truncated,
    windowChars: window.chars,
  });
});
