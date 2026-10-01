import type { DecisionContentSegment, DecisionConversation } from "@reintersect/decisions";
import type { DecisionEvalExpectation } from "#evals/decisions/extraction/assertions";
import type { GoldDecisionGraph, GoldResourceSource } from "#evals/decisions/graph/gold";
import { createHash } from "node:crypto";
import {
  callPath,
  parsePermalinkPath,
  parseReintersectCallRef,
  reintersectCallRef,
} from "@reintersect/effect/schema";
import { Array, Option } from "effect";

const CUID2_BODY_LENGTH = 23;
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

export const deterministicDecisionEvalId = (fixtureName: string, slug: string) => {
  const hash = createHash("sha256").update(`${fixtureName}/${slug}`).digest("hex");
  const letter = LETTERS[Number.parseInt(hash.slice(0, 2), 16) % LETTERS.length];
  const body = BigInt(`0x${hash}`).toString(36).padStart(CUID2_BODY_LENGTH, "0");

  return `${letter}${body.slice(0, CUID2_BODY_LENGTH)}`;
};

const mapResourceReferenceId = (name: string, referenceId: string) =>
  Option.match(parseReintersectCallRef(referenceId), {
    onNone: () => referenceId,
    onSome: (callId) => reintersectCallRef(deterministicDecisionEvalId(name, callId)),
  });

interface MapDecisionFixtureIdentifiersOptions {
  readonly name: string;
  readonly conversation: DecisionConversation;
  readonly expectation: DecisionEvalExpectation;
  readonly goldGraph: GoldDecisionGraph | null;
}

interface MapDecisionConversationIdentifiersOptions {
  readonly name: string;
  readonly conversation: DecisionConversation;
}

export const mapDecisionConversationIdentifiers = ({
  name,
  conversation,
}: MapDecisionConversationIdentifiersOptions): DecisionConversation => {
  const mapId = (slug: string) => deterministicDecisionEvalId(name, slug);
  const mapNullableId = (id: string | null) => (id === null ? null : mapId(id));
  const mapCallUrl = (value: string) => {
    const url = new URL(value);
    const target = parsePermalinkPath(url.pathname);

    if (target?.kind !== "call" && target?.kind !== "callRecap") return value;

    url.pathname = `${callPath({
      teamSlug: target.teamSlug,
      postId: mapId(target.postId),
      callId: mapId(target.callId),
    })}${target.kind === "callRecap" ? "/summary" : ""}`;

    return url.toString();
  };
  const mapSegments = (segments: readonly DecisionContentSegment[]) =>
    Array.map(segments, (segment) => {
      if (segment.type === "personMention") {
        return { ...segment, memberId: mapId(segment.memberId) };
      }
      if (segment.type === "reference") {
        return {
          ...segment,
          referenceId:
            segment.kind === "resource"
              ? mapResourceReferenceId(name, segment.referenceId)
              : mapId(segment.referenceId),
        };
      }

      return segment;
    });

  return {
    ...conversation,
    conversationId: mapId(conversation.conversationId),
    anchorMessageId: mapNullableId(conversation.anchorMessageId),
    resolution:
      conversation.resolution === undefined
        ? undefined
        : {
            ...conversation.resolution,
            resolverMemberId: mapId(conversation.resolution.resolverMemberId),
          },
    title: mapSegments(conversation.title),
    members: Array.map(conversation.members, (member) => ({
      ...member,
      memberId: mapId(member.memberId),
    })),
    ...(conversation.memberNameMatches === undefined
      ? {}
      : {
          memberNameMatches: Array.map(conversation.memberNameMatches, (match) => ({
            ...match,
            memberId: mapId(match.memberId),
          })),
        }),
    references: Array.map(conversation.references ?? [], (reference) => {
      if (reference.kind === "resource" && reference.provider === "reintersect") {
        const callId = mapId(reference.callId);

        return {
          ...reference,
          referenceId: reintersectCallRef(callId),
          identifier: `call:${callId}`,
          callId,
          url: mapCallUrl(reference.url),
          parts: Array.map(reference.parts, (part) => ({
            ...part,
            partId: mapId(part.partId),
            url: part.url === null ? null : mapCallUrl(part.url),
            call: {
              ...part.call,
              callId,
              segmentId: mapId(part.call.segmentId),
              participantId: mapId(part.call.participantId),
            },
          })),
        };
      }

      return {
        ...reference,
        referenceId:
          reference.kind === "resource" ? reference.referenceId : mapId(reference.referenceId),
      };
    }),
    messages: Array.map(conversation.messages, (message) => ({
      ...message,
      messageId: mapId(message.messageId),
      authorMemberId: mapId(message.authorMemberId),
      parentMessageId: mapNullableId(message.parentMessageId),
      content: mapSegments(message.content),
      ...(message.reactions === undefined
        ? {}
        : {
            reactions: Array.map(message.reactions, (reaction) => ({
              ...reaction,
              memberIds: Array.map(reaction.memberIds, mapId),
            })),
          }),
    })),
  };
};

export const mapDecisionFixtureIdentifiers = ({
  name,
  conversation,
  expectation,
  goldGraph,
}: MapDecisionFixtureIdentifiersOptions) => {
  const mapId = (slug: string) => deterministicDecisionEvalId(name, slug);
  const mapIds = (slugs: readonly string[]) => Array.map(slugs, mapId);
  const mapResourceSource = <A extends GoldResourceSource>(source: A) => {
    const referenceId = mapResourceReferenceId(name, source.referenceId);

    return referenceId === source.referenceId
      ? source
      : { ...source, referenceId, partId: mapId(source.partId) };
  };
  const mapSourceIds = <
    A extends {
      sourceMessageIds: readonly string[];
      resourceSources?: readonly GoldResourceSource[];
    },
  >(
    node: A,
  ) => ({
    ...node,
    sourceMessageIds: mapIds(node.sourceMessageIds),
    ...(node.resourceSources === undefined
      ? {}
      : { resourceSources: Array.map(node.resourceSources, mapResourceSource) }),
  });
  const mapStatementIds = <
    A extends { sourceMessageIds: readonly string[]; contributorMemberIds: readonly string[] },
  >(
    node: A,
  ) => ({
    ...mapSourceIds(node),
    contributorMemberIds: mapIds(node.contributorMemberIds),
  });

  const mappedExpectation: DecisionEvalExpectation = {
    ...expectation,
    requiredActionItems: Array.map(expectation.requiredActionItems, (item) => ({
      ...item,
      ownerMemberId: mapId(item.ownerMemberId),
    })),
    ...(expectation.requiredResourceEvidence === undefined
      ? {}
      : {
          requiredResourceEvidence: Array.map(
            expectation.requiredResourceEvidence,
            mapResourceSource,
          ),
        }),
  };
  const mappedGoldGraph: GoldDecisionGraph | null =
    goldGraph === null
      ? null
      : {
          ...goldGraph,
          decision: mapStatementIds(goldGraph.decision),
          goals: Array.map(goldGraph.goals, mapStatementIds),
          entities: Array.map(goldGraph.entities, mapSourceIds),
          evidence: Array.map(goldGraph.evidence, mapStatementIds),
          options: Array.map(goldGraph.options, mapStatementIds),
          actionItems: Array.map(goldGraph.actionItems, (item) => ({
            ...item,
            ownerMemberId: mapId(item.ownerMemberId),
            ownershipSourceMessageIds: mapIds(item.ownershipSourceMessageIds),
          })),
          reviewTriggers: Array.map(goldGraph.reviewTriggers, mapSourceIds),
          unresolvedQuestions: Array.map(goldGraph.unresolvedQuestions, mapStatementIds),
        };

  return {
    conversation: mapDecisionConversationIdentifiers({ name, conversation }),
    expectation: mappedExpectation,
    goldGraph: mappedGoldGraph,
  };
};
