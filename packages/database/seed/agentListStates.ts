import type { PrismaClient } from "@reintersect/database/generatedClient";

const BASE_MS = Date.UTC(2026, 0, 25);
const STEP_MS = 11 * 60 * 1000;

const LONG_TITLE = `Trace why the virtualizer drifts after a park, ${"and then keep going well past any sensible title length so the row has to truncate rather than wrap, ".repeat(3)}and finally summarise it`;

type ListStateRow = {
  slug: string;
  title: string | null;
  hasError?: boolean;
  ongoingStreamId?: string;
  responded?: boolean;
  read?: "none" | "current" | "stale";
  conversationType?: "reintersect" | "claudeCode" | "codex";
  reasoningEffort?: "low" | "medium" | "high" | "max" | "xhigh";
  modelProvider?: "AnthropicClaudeCode" | "OpenAICodex";
  deleted?: boolean;
};

const LIST_STATES: ListStateRow[] = [
  { slug: "unread", title: "Unread — a reply landed while you were away", responded: true },
  {
    slug: "read",
    title: "Read — you have already seen this reply",
    responded: true,
    read: "current",
  },
  {
    slug: "staleread",
    title: "Stale read — read once, then answered again",
    responded: true,
    read: "stale",
  },
  {
    slug: "responding",
    title: "Responding — spinner and a suppressed unread dot",
    responded: true,
    ongoingStreamId: "ltcvstreamresponding",
  },
  { slug: "failed", title: "Failed — last response did not finish", hasError: true },
  {
    slug: "respondingfailed",
    title: "Responding and failed — the spinner must win",
    hasError: true,
    ongoingStreamId: "ltcvstreamboth",
  },
  { slug: "longtitle", title: LONG_TITLE, responded: true },
  { slug: "notitle", title: null, responded: true },
  { slug: "literalnewchat", title: "New Chat", responded: true },
  {
    slug: "emojititle",
    title: "🚀 اختبار الاتجاه — mixed direction and graphemes 🧪",
    responded: true,
  },
  {
    slug: "claudecode",
    title: "Claude Code harness, max effort",
    conversationType: "claudeCode",
    reasoningEffort: "max",
    responded: true,
  },
  {
    slug: "codex",
    title: "Codex harness, xhigh effort",
    conversationType: "codex",
    reasoningEffort: "xhigh",
    modelProvider: "OpenAICodex",
    responded: true,
  },
  { slug: "deleted", title: "Soft deleted — must never appear in the list", deleted: true },
];

const CHILD_SLUGS = ["childfirst", "childsecond"];

const conversationId = (slug: string) => `ltcv${slug}`;

const listStateLastMessageAt = (index: number) => new Date(BASE_MS + index * STEP_MS + 60_000);

const childCreatedAt = (index: number) =>
  new Date(BASE_MS + (LIST_STATES.length + index) * STEP_MS);

interface SeedAgentListStatesOptions {
  db: PrismaClient;
  memberId: string;
  organizationId: string;
}

export const seedAgentListStates = async ({
  db,
  memberId,
  organizationId,
}: SeedAgentListStatesOptions) => {
  await db.memberAgentConversation.createMany({
    data: LIST_STATES.map((row, index) => {
      const createdAt = new Date(BASE_MS + index * STEP_MS);
      const lastMessageAt = listStateLastMessageAt(index);

      return {
        id: conversationId(row.slug),
        memberId,
        organizationId,
        title: row.title,
        conversationType: row.conversationType ?? "reintersect",
        modelProvider: row.modelProvider ?? "AnthropicClaudeCode",
        modelId: row.modelProvider === "OpenAICodex" ? "gpt-5.5-codex" : "claude-opus-4-5",
        reasoningEffort: row.reasoningEffort ?? "medium",
        lastRespondedAt: row.responded === true ? lastMessageAt : null,
        lastMessageAt,
        deletedAt: row.deleted === true ? new Date(BASE_MS) : null,
        createdAt,
        updatedAt: lastMessageAt,
      };
    }),
  });

  await db.memberAgentConversationState.createMany({
    data: LIST_STATES.map((row, index) => ({
      id: conversationId(row.slug),
      eventCount: 2,
      messageCount: 2,
      hasError: row.hasError ?? false,
      ongoingStreamId: row.ongoingStreamId ?? null,
      updatedAt: listStateLastMessageAt(index),
    })),
  });

  await db.memberAgentConversationRead.createMany({
    data: LIST_STATES.filter(({ read }) => read === "current" || read === "stale").map((row) => {
      const index = LIST_STATES.indexOf(row);
      const respondedAt = BASE_MS + index * STEP_MS + 60_000;

      return {
        id: `ltcvread${row.slug}`,
        memberId,
        conversationId: conversationId(row.slug),
        lastReadAt: new Date(row.read === "current" ? respondedAt + 30_000 : respondedAt - 30_000),
      };
    }),
  });

  await db.memberAgentConversation.createMany({
    data: CHILD_SLUGS.map((slug, index) => {
      const createdAt = childCreatedAt(index);

      return {
        id: conversationId(slug),
        memberId,
        organizationId,
        parentId: conversationId("unread"),
        title: `Sub-conversation ${index + 1} — hidden from the list`,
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
    data: CHILD_SLUGS.map((slug, index) => ({
      id: conversationId(slug),
      updatedAt: childCreatedAt(index),
    })),
  });
};
