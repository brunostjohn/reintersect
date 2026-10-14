import type {
  MemoryExtractionIdentities,
  MemoryExtractionSource,
  MemoryMessageIdentity,
} from "@reintersect/agent-memory";
import { createHash } from "node:crypto";
import { Array, Match } from "effect";

const CUID2_BODY_LENGTH = 23;
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

export const deterministicMemoryEvalId = (fixtureName: string, slug: string) => {
  const hash = createHash("sha256").update(`${fixtureName}/${slug}`).digest("hex");
  const letter = LETTERS.charAt(Number.parseInt(hash.slice(0, 2), 16) % LETTERS.length);
  const body = BigInt(`0x${hash}`).toString(36).padStart(CUID2_BODY_LENGTH, "0");

  return `${letter}${body.slice(0, CUID2_BODY_LENGTH)}`;
};

type MapId = (slug: string) => string;

const mapNullableId = (mapId: MapId, slug: string | null) => (slug === null ? null : mapId(slug));

const mapMessageIdentity = (mapId: MapId) =>
  Match.type<MemoryMessageIdentity>().pipe(
    Match.discriminatorsExhaustive("kind")({
      agentConversation: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        conversationId: mapId(identity.conversationId),
        messageId: mapNullableId(mapId, identity.messageId),
        eventId: mapNullableId(mapId, identity.eventId),
      }),
      codingCommand: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        conversationId: mapId(identity.conversationId),
        codingCommandId: mapId(identity.codingCommandId),
      }),
      codingSession: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        codingSessionId: mapId(identity.codingSessionId),
        eventId: mapId(identity.eventId),
      }),
      post: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        postId: mapId(identity.postId),
      }),
      reply: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        postId: mapNullableId(mapId, identity.postId),
        replyId: mapId(identity.replyId),
      }),
      call: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        callId: mapId(identity.callId),
        postId: mapId(identity.postId),
        segment: { ...identity.segment, id: mapId(identity.segment.id) },
      }),
      connector: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
      }),
      directMessage: (identity): MemoryMessageIdentity => ({
        ...identity,
        authorMemberId: mapNullableId(mapId, identity.authorMemberId),
        memberChatMessageId: mapId(identity.memberChatMessageId),
      }),
    }),
  );

const mapIdentities = (
  mapId: MapId,
  identities: MemoryExtractionIdentities,
): MemoryExtractionIdentities => ({
  organizationId: mapId(identities.organizationId),
  members: Array.map(identities.members, (entry) => ({
    ...entry,
    memberId: mapId(entry.memberId),
  })),
  circleIds: Array.map(identities.circleIds, (entry) => ({
    ...entry,
    teamId: mapId(entry.teamId),
  })),
  repositoryIds: Array.map(identities.repositoryIds, (entry) => ({
    ...entry,
    repositoryId: mapId(entry.repositoryId),
  })),
  memoryIds: Array.map(identities.memoryIds, (entry) => ({
    ...entry,
    memoryId: mapId(entry.memoryId),
  })),
  messageIds: Array.map(identities.messageIds, mapMessageIdentity(mapId)),
});

export interface MapMemoryFixtureIdentifiersOptions {
  readonly name: string;
  readonly source: MemoryExtractionSource;
}

export const mapMemoryFixtureIdentifiers = ({
  name,
  source,
}: MapMemoryFixtureIdentifiersOptions): MemoryExtractionSource => ({
  ...source,
  identities: mapIdentities((slug) => deterministicMemoryEvalId(name, slug), source.identities),
});
