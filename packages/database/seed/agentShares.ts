import type { PrismaClient } from "@reintersect/database/generatedClient";
import {
  assistantMessage,
  labelPrompt,
  messageTiming,
  stepStart,
  textPart,
} from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID, FRENS_TEAM_ID } from "./ids";

const BASE_MS = Date.UTC(2026, 0, 26);
const STEP_MS = 5 * 60 * 1000;

interface SharedTurn {
  authorId: string;
  promptId: string;
  prompt: string;
  assistantId: string;
  reply: string;
}

interface MemberGrant {
  id: string;
  memberId: string;
}

interface SeedReaction {
  id: string;
  memberId: string;
  emoji: string;
  userMessageId?: string;
  assistantMessageId?: string;
}

interface CircleGrant {
  id: string;
  teamId: string;
}

interface SharedConversationSpec {
  id: string;
  title: string;
  ownerMemberId: string;
  startMs: number;
  turns: SharedTurn[];
  memberGrants: MemberGrant[];
  circleGrants: CircleGrant[];
  caughtUpMemberIds: string[];
  reactions?: SeedReaction[];
}

const SHARED_CONVERSATIONS: SharedConversationSpec[] = [
  {
    id: "ltcvsharedactive",
    title: "Shared: retro prep with Fabia",
    ownerMemberId: BRUNO_MEMBER_ID,
    startMs: BASE_MS,
    turns: [
      {
        authorId: BRUNO_MEMBER_ID,
        promptId: "ltshactiveu1",
        prompt: "Pull the open action items from last week's retro post.",
        assistantId: "ltshactiveassista0000001",
        reply: "Found six open action items across the retro thread. Three are unowned.",
      },
      {
        authorId: FABIA_MEMBER_ID,
        promptId: "ltshactiveu2",
        prompt: "Assign suggested owners for the unowned ones and group them by team.",
        assistantId: "ltshactiveassista0000002",
        reply: "Grouped the six items by team and suggested owners for the three unowned ones.",
      },
    ],
    memberGrants: [{ id: "ltshgrantactivefabia", memberId: FABIA_MEMBER_ID }],
    circleGrants: [],
    caughtUpMemberIds: [FABIA_MEMBER_ID],
    reactions: [
      {
        id: "ltshreactactive1",
        memberId: FABIA_MEMBER_ID,
        emoji: "👍",
        userMessageId: "ltshactiveu1",
      },
      {
        id: "ltshreactactive2",
        memberId: BRUNO_MEMBER_ID,
        emoji: "🎉",
        assistantMessageId: "ltshactiveassista0000002",
      },
      {
        id: "ltshreactactive3",
        memberId: FABIA_MEMBER_ID,
        emoji: "🎉",
        assistantMessageId: "ltshactiveassista0000002",
      },
      {
        id: "ltshreactactive4",
        memberId: FABIA_MEMBER_ID,
        emoji: "❤️",
        assistantMessageId: "ltshactiveassista0000002",
      },
    ],
  },
  {
    id: "ltcvsharedinvite",
    title: "Shared: waiting for Bruno to join",
    ownerMemberId: FABIA_MEMBER_ID,
    startMs: BASE_MS + 60 * 60 * 1000,
    turns: [
      {
        authorId: FABIA_MEMBER_ID,
        promptId: "ltshinviteu1",
        prompt: "Draft an outline for the onboarding revamp brief.",
        assistantId: "ltshinviteassista0000001",
        reply: "Here's a five-section outline for the onboarding revamp brief.",
      },
    ],
    memberGrants: [{ id: "ltshgrantinvitebruno", memberId: BRUNO_MEMBER_ID }],
    circleGrants: [],
    caughtUpMemberIds: [FABIA_MEMBER_ID],
  },
  {
    id: "ltcvsharedcircle",
    title: "Shared: Frens launch checklist",
    ownerMemberId: BRUNO_MEMBER_ID,
    startMs: BASE_MS + 2 * 60 * 60 * 1000,
    turns: [
      {
        authorId: BRUNO_MEMBER_ID,
        promptId: "ltshcircleu1",
        prompt: "Build a launch checklist from the Frens planning posts.",
        assistantId: "ltshcircleassista0000001",
        reply: "Drafted a twelve-step launch checklist from the Frens planning posts.",
      },
      {
        authorId: AUSTIN_MEMBER_ID,
        promptId: "ltshcircleu2",
        prompt: "Mark the infra steps as done and flag anything blocked on vendors.",
        assistantId: "ltshcircleassista0000002",
        reply: "Marked four infra steps done and flagged two steps blocked on vendor access.",
      },
    ],
    memberGrants: [],
    circleGrants: [{ id: "ltshgrantcirclefrens", teamId: FRENS_TEAM_ID }],
    caughtUpMemberIds: [AUSTIN_MEMBER_ID],
  },
];

const turnTimes = (spec: SharedConversationSpec, index: number) => {
  const promptAt = spec.startMs + index * 2 * STEP_MS;

  return { promptAt, replyAt: promptAt + STEP_MS };
};

const seedSharedConversation = async (
  db: PrismaClient,
  organizationId: string,
  spec: SharedConversationSpec,
) => {
  const distinctAuthors = [...new Set(spec.turns.map(({ authorId }) => authorId))];
  const lastTurn = spec.turns[spec.turns.length - 1];
  const { replyAt: lastReplyAt } = turnTimes(spec, spec.turns.length - 1);
  const replies = spec.turns.map((turn, index) => {
    const { promptAt, replyAt } = turnTimes(spec, index);
    const replyEventId = deterministicUlid(replyAt, turn.assistantId);
    const message = assistantMessage({
      id: turn.assistantId,
      parts: [stepStart(), textPart(turn.reply)],
      timing: messageTiming({ startedAt: promptAt, steps: 1, stepMs: STEP_MS }),
    });

    return {
      turn,
      replyAt,
      message,
      rows: transcriptRows({
        conversationId: spec.id,
        parentEvent: { id: replyEventId, sortPath: replyEventId },
        message,
        settled: true,
      }),
    };
  });

  await db.memberAgentConversation.create({
    data: {
      id: spec.id,
      memberId: spec.ownerMemberId,
      organizationId,
      title: spec.title,
      conversationType: "reintersect",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-4-5",
      reasoningEffort: "medium",
      hasMultipleParticipants: distinctAuthors.length > 1,
      lastRespondedAt: new Date(lastReplyAt),
      lastRespondedById: lastTurn.authorId,
      lastMessageAt: new Date(lastReplyAt),
      createdAt: new Date(spec.startMs),
      updatedAt: new Date(lastReplyAt),
      state: {
        create: {
          eventCount: spec.turns.length * 2,
          messageCount: spec.turns.length * 2,
          updatedAt: new Date(lastReplyAt),
        },
      },
    },
  });

  await db.memberAgentConversationUserMessage.createMany({
    data: spec.turns.map((turn, index) => ({
      id: turn.promptId,
      conversationId: spec.id,
      authorId: turn.authorId,
      content: labelPrompt(turn.prompt),
      createdAt: new Date(turnTimes(spec, index).promptAt),
      updatedAt: new Date(turnTimes(spec, index).promptAt),
    })),
  });

  await db.memberAgentConversationAssistantMessage.createMany({
    data: replies.map(({ turn, replyAt, message, rows }) => ({
      id: turn.assistantId,
      conversationId: spec.id,
      triggeredById: turn.authorId,
      ...transcriptMessageData({ message, rows, seededAt: new Date(replyAt) }),
      modelProvider: "AnthropicClaudeCode" as const,
      modelId: "claude-opus-4-5",
      createdAt: new Date(replyAt),
      updatedAt: new Date(replyAt),
    })),
  });

  await db.memberAgentConversationEvent.createMany({
    data: spec.turns.flatMap((turn, index) => {
      const { promptAt, replyAt } = turnTimes(spec, index);
      const promptEventId = deterministicUlid(promptAt, turn.promptId);
      const replyEventId = deterministicUlid(replyAt, turn.assistantId);

      return [
        {
          id: promptEventId,
          conversationId: spec.id,
          sortPath: promptEventId,
          userMessageId: turn.promptId,
        },
        {
          id: replyEventId,
          conversationId: spec.id,
          sortPath: replyEventId,
          assistantMessageId: turn.assistantId,
        },
      ];
    }),
  });
  await insertTranscriptRows({ tx: db, rows: replies.map(({ rows }) => rows) });

  await db.sharedMemberToMemberAgentConversation.createMany({
    data: spec.memberGrants.map((grant) => ({
      id: grant.id,
      memberId: grant.memberId,
      conversationId: spec.id,
      permission: "readWrite" as const,
      grantedById: spec.ownerMemberId,
      createdAt: new Date(spec.startMs),
      updatedAt: new Date(spec.startMs),
    })),
  });

  await db.sharedCircleToMemberAgentConversation.createMany({
    data: spec.circleGrants.map((grant) => ({
      id: grant.id,
      teamId: grant.teamId,
      conversationId: spec.id,
      permission: "readWrite" as const,
      grantedById: spec.ownerMemberId,
      createdAt: new Date(spec.startMs),
      updatedAt: new Date(spec.startMs),
    })),
  });

  await db.memberAgentConversationParticipant.createMany({
    data: distinctAuthors.map((authorId) => {
      const lastPromptIndex = spec.turns.reduce(
        (last, turn, index) => (turn.authorId === authorId ? index : last),
        -1,
      );
      const lastParticipatedAt = new Date(turnTimes(spec, lastPromptIndex).promptAt);

      return {
        id: `ltshpart${spec.id.slice(4)}${distinctAuthors.indexOf(authorId)}`,
        memberId: authorId,
        conversationId: spec.id,
        lastParticipatedAt,
      };
    }),
  });

  await db.memberAgentConversationRead.createMany({
    data: spec.caughtUpMemberIds.map((memberId) => ({
      id: `ltshread${spec.id.slice(4)}${spec.caughtUpMemberIds.indexOf(memberId)}`,
      memberId,
      conversationId: spec.id,
      lastReadAt: new Date(lastReplyAt + 60_000),
    })),
  });

  await db.memberAgentConversationMessageReaction.createMany({
    data: (spec.reactions ?? []).map((reaction, index) => ({
      ...reaction,
      createdAt: new Date(lastReplyAt + (index + 1) * 1000),
      updatedAt: new Date(lastReplyAt + (index + 1) * 1000),
    })),
  });
};

interface SeedSharedConversationsOptions {
  db: PrismaClient;
  organizationId: string;
}

export const seedSharedConversations = async ({
  db,
  organizationId,
}: SeedSharedConversationsOptions) => {
  for (const spec of SHARED_CONVERSATIONS) {
    await seedSharedConversation(db, organizationId, spec);
  }
};

export const seedOwnerParticipantRows = async (db: PrismaClient) => {
  const conversations = await db.memberAgentConversation.findMany({
    select: { id: true, memberId: true, lastMessageAt: true },
  });

  await db.memberAgentConversationParticipant.createMany({
    data: conversations.map(({ id, memberId, lastMessageAt }) => ({
      id: `ltpt${id}`,
      memberId,
      conversationId: id,
      lastParticipatedAt: lastMessageAt,
    })),
    skipDuplicates: true,
  });
};
