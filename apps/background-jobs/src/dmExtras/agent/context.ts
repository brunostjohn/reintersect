import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyRoom } from "#circleAgent/contextTypes";
import type { DmPair } from "#dmExtras/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, String } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_DIRECT_SELECT,
  directMessageInput,
  loadAgentMessages,
} from "#ai/agentMessages/index";
import { personLabel } from "#ai/execute/text";
import { withMessageAttachments } from "#ai/messageAttachments";
import { promptContextValue } from "#ai/prompts/index";
import { resolveSensitiveValues } from "#ai/sensitiveValues";
import { storyContextLines } from "#ai/storiesContext";
import { Audience } from "#ai/tools/audience";
import { StoryContextSource } from "#ai/types";
import { loadCircleAgentCapabilities } from "#circleAgent/capabilities";
import { loadRequestImages } from "#circleAgent/requestImages";
import { pairWhere } from "#dmExtras/load";
import {
  type DmAgentMemoryEntry,
  loadPairMemories,
  loadSharedMemories,
  makeDmAgentMemoryPermissions,
} from "./memory.ts";
import { loadDmAgentEmoji, loadPairCallLines } from "./room.ts";
import { sharedCircleIds } from "./sharedCircles.ts";
import { countTranscript, loadTranscriptSlice } from "./transcript.ts";

export const DM_AGENT_TRANSCRIPT_MESSAGES = AGENT_MESSAGE_BUDGETS.direct.count;

export const DM_AGENT_SHARED_CIRCLES_LISTED = 40;

const NO_UNMENTIONABLE_ASKER = "";

export interface DmAgentPerson {
  readonly memberId: string;
  readonly userId: string;
  readonly name: string;
  readonly timeZone: string | null;
}

export interface DmAgentSharedCircle {
  readonly id: string;
  readonly name: string;
}

const loadPeople = Effect.fn("dmExtras.agent.people")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: {
      id: { in: [pair.memberAId, pair.memberBId] },
      organizationId: pair.organizationId,
      deactivated: false,
    },
    select: {
      id: true,
      userId: true,
      timeZone: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });

  return HashMap.fromIterable(
    Array.map(
      members,
      (member) =>
        [
          member.id,
          {
            memberId: member.id,
            userId: member.userId,
            name: personLabel(member.user),
            timeZone: member.timeZone,
          } satisfies DmAgentPerson,
        ] as const,
    ),
  );
});

const loadSharedCircles = Effect.fn("dmExtras.agent.sharedCircleNames")(function* (
  circleIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const circles = yield* db.team.findMany({
    where: { id: { in: [...circleIds] } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: DM_AGENT_SHARED_CIRCLES_LISTED,
    select: { id: true, name: true },
  });

  return Array.map(
    circles,
    ({ id, name }): DmAgentSharedCircle => ({ id, name: promptContextValue(name) }),
  );
});

export interface LoadDmAgentContextOptions {
  readonly pair: DmPair;
  readonly sourceMessageId: string;
  readonly mentionerId: string;
  readonly agentMessageId: string;
  readonly acceptsImages: boolean;
  readonly asOf: Date;
}

export const loadDmAgentContext = Effect.fn("dmExtras.agent.context")(function* ({
  pair,
  sourceMessageId,
  mentionerId,
  agentMessageId,
  acceptsImages,
  asOf,
}: LoadDmAgentContextOptions) {
  const db = yield* PrismaService;

  const people = yield* loadPeople(pair);
  const partnerId = mentionerId === pair.memberAId ? pair.memberBId : pair.memberAId;
  const source = yield* db.memberChatMessage
    .findFirst({
      where: { id: sourceMessageId, kind: "message", ...pairWhere(pair) },
      select: AGENT_MESSAGE_DIRECT_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable));
  const loaded = Option.all({
    mentioner: HashMap.get(people, mentionerId),
    partner: HashMap.get(people, partnerId),
    source,
  });

  if (Option.isNone(loaded)) return Option.none();

  const { mentioner, partner } = loaded.value;
  const requestContent = withMessageAttachments({
    content: loaded.value.source.content as JSONContent,
    attachments: loaded.value.source.attachments,
  });
  const subject = {
    memberId: mentioner.memberId,
    orgId: pair.organizationId,
    userId: mentioner.userId,
  };

  const memberIds = [pair.memberAId, pair.memberBId] as const;
  const conversation = { memberIds, organizationId: pair.organizationId };

  const [circleIds, capabilities, sensitiveValues, messageCount, calls] = yield* Effect.all(
    [
      sharedCircleIds(pair),
      loadCircleAgentCapabilities({ organizationId: pair.organizationId, userId: subject.userId }),
      resolveSensitiveValues({ personalAvailable: false, user: subject }),
      countTranscript(conversation),
      loadPairCallLines({ conversation, viewer: subject }),
    ],
    { concurrency: "unbounded" },
  );
  const audience = Audience.Pair({ memberIds, allowedCircleIds: circleIds, sourceMessageId });
  const [latest, requestMessages] = yield* Effect.all(
    [
      loadTranscriptSlice({
        conversation,
        side: "before",
        anchor: Option.none(),
        take: DM_AGENT_TRANSCRIPT_MESSAGES,
        reader: { audience, viewer: subject },
      }),
      loadAgentMessages({
        rows: [directMessageInput(loaded.value.source)],
        audience,
        viewer: Option.some(subject),
        budget: AGENT_MESSAGE_BUDGETS.request,
      }),
    ],
    { concurrency: "unbounded" },
  );
  const transcript = latest.entries;
  const request = Option.match(Array.head(requestMessages), {
    onNone: () => "",
    onSome: ({ body }) => body,
  });
  const noMemories = Effect.succeed(Array.empty<DmAgentMemoryEntry>());

  const [
    sharedCircles,
    pairMemories,
    sharedMemories,
    requestImages,
    memoryPermissions,
    emoji,
    stories,
  ] = yield* Effect.all(
    [
      loadSharedCircles(circleIds),
      capabilities.memory ? loadPairMemories(pair) : noMemories,
      capabilities.memory && String.isNonEmpty(String.trim(request))
        ? loadSharedMemories({
            pair,
            sharedCircleIds: circleIds,
            subject,
            query: request,
            sensitiveValues,
          })
        : noMemories,
      loadRequestImages({ content: requestContent, audience, member: subject, acceptsImages }),
      makeDmAgentMemoryPermissions({
        pair,
        sharedCircleIds: circleIds,
        agentMessageId,
        sensitiveValues,
      }),
      loadDmAgentEmoji({ conversation, circleIds, transcript }),
      storyContextLines({
        reader: subject,
        audience,
        source: StoryContextSource.DirectMessages({ memberIds }),
      }),
    ],
    { concurrency: "unbounded" },
  );

  yield* Effect.annotateCurrentSpan({
    "dm_agent.shared_circles": circleIds.length,
    "dm_agent.pair_memories": pairMemories.length,
    "dm_agent.shared_memories": sharedMemories.length,
    "dm_agent.request_images": requestImages.length,
    "dm_agent.transcript_total": messageCount,
  });

  return Option.some({
    asOf,
    pair,
    sourceMessageId,
    mentioner,
    partner,
    subject,
    transcript,
    omittedCount: Math.max(0, messageCount - transcript.length),
    request,
    sharedCircles,
    sharedCircleCount: circleIds.length,
    pairMemories,
    sharedMemories,
    calls,
    emoji,
    stories,
    requestImages,
    audience,
    capabilities,
    memoryPermissions,
    room: {
      usableEmoji: emoji.usable,
      roster: Array.map([mentioner, partner], ({ memberId, name }) => ({ memberId, name })),
      askerMemberId: NO_UNMENTIONABLE_ASKER,
    } satisfies CircleAgentReplyRoom,
  });
});

export type DmAgentContext = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadDmAgentContext>>
>;
