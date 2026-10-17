import { PrismaPg } from "@prisma/adapter-pg";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, PrismaClient, testPostId } from "@reintersect/database";
import { seededRandom } from "@reintersect/database/loadtestContent";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const ID_PREFIX = "ltconvo";
const CONVERSATION_COUNT = Number(process.env.LOADTEST_AGENT_CONVERSATION_COUNT ?? 520);
const BASE_MS = Date.UTC(2026, 0, 1);
const CONVERSATION_STEP_MS = 37 * 60 * 1000;
const PARENT_COUNT = 3;
const CHILD_COUNT = 8;

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const TOPICS = [
  "Debugging the Redis reconnect loop",
  "Why does the virtualizer drift after a park",
  "Draft the release notes for the agents beta",
  "Compare Postgres partitioning strategies",
  "Explain this stack trace from the worker",
  "Summarise yesterday's incident thread",
  "Rewrite the onboarding email in a warmer voice",
  "What changed in the Zero upgrade",
  "Plan the migration off the vendored fork",
  "Find every caller of scheduleCommentSync",
  "Turn these notes into a design doc",
  "Audit the tenant token search rules",
] as const;

const MODELS = [
  { modelProvider: "AnthropicClaudeCode", modelId: "claude-opus-4-5" },
  { modelProvider: "OpenAICodex", modelId: "gpt-5.5-codex" },
] as const;

const CONVERSATION_TYPES = ["reintersect", "claudeCode", "codex"] as const;
const REASONING_EFFORTS = ["low", "medium", "high", "max", "xhigh"] as const;

const LONG_TITLE = `Trace why the virtualizer drifts after a park, ${"and keep going well past any sensible title length so the row truncates instead of wrapping, ".repeat(3)}then summarise it`;

const conversationId = (index: number) => `${ID_PREFIX}${String(index).padStart(4, "0")}`;

const childId = (index: number) => `${ID_PREFIX}child${String(index).padStart(3, "0")}`;

const childCreatedAt = (index: number) =>
  new Date(BASE_MS + (CONVERSATION_COUNT + index) * CONVERSATION_STEP_MS);

const conversationTitle = (index: number) => {
  if (index % 40 === 7) return null;
  if (index % 40 === 11) return "New Chat";
  if (index % 40 === 19) return LONG_TITLE;
  if (index % 40 === 23) return "🚀 اختبار الاتجاه — mixed direction and graphemes 🧪";

  const topic = TOPICS[index % TOPICS.length];

  return index < TOPICS.length ? topic : `${topic} (${Math.floor(index / TOPICS.length) + 1})`;
};

const hasResponded = (index: number) => index % 3 === 0;

const respondedAtMs = (index: number) =>
  BASE_MS + index * CONVERSATION_STEP_MS + Math.round(seededRandom(index) * CONVERSATION_STEP_MS);

const readState = (index: number) => {
  if (!hasResponded(index)) return "none";
  if (index % 9 === 0) return "current";
  if (index % 9 === 3) return "stale";

  return "none";
};

const removeExisting = async () => {
  await db.memberAgentConversationRead.deleteMany({
    where: { conversationId: { startsWith: ID_PREFIX } },
  });
  await db.memberAgentConversation.deleteMany({
    where: { id: { startsWith: `${ID_PREFIX}child` } },
  });
  const removed = await db.memberAgentConversation.deleteMany({
    where: { id: { startsWith: ID_PREFIX } },
  });

  return removed.count;
};

const main = async () => {
  const removed = await removeExisting();

  if (process.env.LOADTEST_CLEAN === "1") {
    console.log(`Removed ${removed} load-test agent conversations.`);
    return;
  }

  const member = await db.member.findUnique({
    where: { id: BRUNO_MEMBER_ID },
    select: { id: true, organizationId: true },
  });
  if (member === null) {
    throw new Error("Seeded Bruno member not found — run the normal seed first.");
  }

  await db.memberAgentConversation.createMany({
    data: Array.from({ length: CONVERSATION_COUNT }, (_unused, index) => {
      const createdAt = new Date(BASE_MS + index * CONVERSATION_STEP_MS);
      const lastMessageAt = new Date(respondedAtMs(index));
      const model = MODELS[index % MODELS.length];

      return {
        id: conversationId(index),
        memberId: BRUNO_MEMBER_ID,
        organizationId: member.organizationId,
        title: conversationTitle(index),
        conversationType: CONVERSATION_TYPES[index % CONVERSATION_TYPES.length],
        modelProvider: model.modelProvider,
        modelId: model.modelId,
        reasoningEffort: REASONING_EFFORTS[index % REASONING_EFFORTS.length],
        contextWindow: index % 5 === 0 ? 200_000 : null,
        initiatedFromPostId: index % 29 === 0 ? testPostId(index % 200) : null,
        lastRespondedAt: hasResponded(index) ? lastMessageAt : null,
        lastMessageAt,
        deletedAt: index % 47 === 13 ? createdAt : null,
        createdAt,
        updatedAt: lastMessageAt,
      };
    }),
  });

  await db.memberAgentConversationState.createMany({
    data: Array.from({ length: CONVERSATION_COUNT }, (_unused, index) => ({
      id: conversationId(index),
      eventCount: 2 + (index % 17),
      messageCount: 2 + (index % 17),
      hasError: index % 23 === 0,
      ongoingStreamId: index % 31 === 0 ? `${ID_PREFIX}stream${index}` : null,
      updatedAt: new Date(respondedAtMs(index)),
    })),
  });

  await db.memberAgentConversationParticipant.createMany({
    data: Array.from({ length: CONVERSATION_COUNT }, (_unused, index) => ({
      id: `${ID_PREFIX}part${String(index).padStart(4, "0")}`,
      memberId: BRUNO_MEMBER_ID,
      conversationId: conversationId(index),
      lastParticipatedAt: new Date(respondedAtMs(index)),
    })),
  });

  await db.memberAgentConversationRead.createMany({
    data: Array.from({ length: CONVERSATION_COUNT }, (_unused, index) => index)
      .filter((index) => readState(index) !== "none")
      .map((index) => ({
        id: `${ID_PREFIX}read${String(index).padStart(4, "0")}`,
        memberId: BRUNO_MEMBER_ID,
        conversationId: conversationId(index),
        lastReadAt: new Date(
          respondedAtMs(index) + (readState(index) === "current" ? 60_000 : -60_000),
        ),
      })),
  });

  await db.memberAgentConversation.createMany({
    data: Array.from({ length: CHILD_COUNT }, (_unused, index) => {
      const createdAt = childCreatedAt(index);

      return {
        id: childId(index),
        memberId: BRUNO_MEMBER_ID,
        organizationId: member.organizationId,
        parentId: conversationId(index % PARENT_COUNT),
        title: `Sub-conversation ${index} — must stay out of the list`,
        conversationType: "reintersect" as const,
        modelProvider: "AnthropicClaudeCode" as const,
        modelId: "claude-opus-4-5",
        lastMessageAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      };
    }),
  });

  await db.memberAgentConversationState.createMany({
    data: Array.from({ length: CHILD_COUNT }, (_unused, index) => ({
      id: childId(index),
      updatedAt: childCreatedAt(index),
    })),
  });

  await db.memberAgentConversationRead.create({
    data: {
      id: `${ID_PREFIX}readforeign`,
      memberId: AUSTIN_MEMBER_ID,
      conversationId: conversationId(1),
      lastReadAt: new Date(BASE_MS),
    },
  });

  console.log(
    `Replaced ${removed} and wrote ${CONVERSATION_COUNT} load-test agent conversations plus ${CHILD_COUNT} children for ${BRUNO_MEMBER_ID}.`,
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
