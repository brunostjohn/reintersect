import type { DecisionContentSegment, DecisionConversation } from "@reintersect/decisions";
import type { DecisionEvalExpectation } from "#evals/decisions/extraction/assertions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import { createHash } from "node:crypto";
import { Array } from "effect";

const CUID2_BODY_LENGTH = 23;
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

export const deterministicDecisionEvalId = (fixtureName: string, slug: string) => {
  const hash = createHash("sha256").update(`${fixtureName}/${slug}`).digest("hex");
  const letter = LETTERS[Number.parseInt(hash.slice(0, 2), 16) % LETTERS.length];
  const body = BigInt(`0x${hash}`).toString(36).padStart(CUID2_BODY_LENGTH, "0");

  return `${letter}${body.slice(0, CUID2_BODY_LENGTH)}`;
};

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
  const mapSegments = (segments: readonly DecisionContentSegment[]) =>
    Array.map(segments, (segment) => {
      if (segment.type === "personMention") {
        return { ...segment, memberId: mapId(segment.memberId) };
      }
      if (segment.type === "reference" && segment.kind !== "resource") {
        return { ...segment, referenceId: mapId(segment.referenceId) };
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
    references: Array.map(conversation.references ?? [], (reference) => ({
      ...reference,
      referenceId:
        reference.kind === "resource" ? reference.referenceId : mapId(reference.referenceId),
    })),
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
  const mapSourceIds = <A extends { sourceMessageIds: readonly string[] }>(node: A) => ({
    ...node,
    sourceMessageIds: mapIds(node.sourceMessageIds),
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
