import type { CandidateCard, ChatMessage } from "@reintersect/chat-structuring/contract";
import type { MessageLabel } from "@reintersect/chat-structuring/rules";
import {
  AssignModelOutputSchema,
  buildAssignPrompt,
  buildAssignRepairPrompt,
  fromAssignAliases,
} from "@reintersect/background-jobs/modelContracts";
import { newConversationKey, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  answerFrom,
  BASE_MS,
  chatMessage,
  liveCard,
  minutesAfter,
  PEOPLE,
  refusalFrom,
} from "./modelTestKit";

const ASSIGN_MODEL = "reintersect-e2e/assign";

const BACKFILL_BATCHES = 30;

const BACKFILL_BATCH_SIZE = 10;

const BACKFILL_TOPICS = ["pricing", "onboarding", "billing", "hiring", "roadmap", "support"];

interface PlaceOptions {
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly labels?: ReadonlyMap<string, MessageLabel>;
}

const place = ({ cards, stream, targets, labels = new Map() }: PlaceOptions) => {
  const { prompt, aliases } = buildAssignPrompt({
    request: { atMs: BASE_MS + 3_600_000, cards, stream, targets, lookahead: [], labels },
    people: PEOPLE,
    statuses: Option.none(),
  });
  const answer = answerFrom({ model: ASSIGN_MODEL, prompt, schema: AssignModelOutputSchema });

  return { prompt, answer, mapping: fromAssignAliases(answer, aliases) };
};

const conversationOf = (mapping: ReturnType<typeof place>["mapping"], messageId: string) =>
  Array.findFirst(
    mapping.output.assignments,
    (assignment) => assignment.messageId === messageId,
  ).pipe(
    Option.map(({ conversation }) => conversation),
    Option.getOrNull,
  );

const PRICING = liveCard({ id: "post-pricing", title: "Pricing page launch" });

const EMAILS = liveCard({ id: "post-emails", title: "Email templates" });

const FILED = chatMessage({ id: "m-1", text: "shipping the pricing page friday?" });

describe("the fake assign answer", () => {
  it("files each target by small talk, reply, shared title words, then a new conversation", () => {
    const targets = [
      chatMessage({ id: "t-1", authorId: "kai", text: "morning all", createdAt: minutesAfter(1) }),
      chatMessage({ id: "t-2", text: "the email footer is broken", createdAt: minutesAfter(2) }),
      chatMessage({
        id: "t-3",
        authorId: "kai",
        text: "yes, copy is ready",
        replyToId: "m-1",
        createdAt: minutesAfter(3),
      }),
      chatMessage({
        id: "t-4",
        text: "Offsite budget needs approval this week.",
        createdAt: minutesAfter(4),
      }),
      chatMessage({
        id: "t-5",
        authorId: "bo",
        text: "who approves the offsite budget?",
        createdAt: minutesAfter(5),
      }),
      chatMessage({
        id: "t-6",
        authorId: "bo",
        text: "e2e-unsure venue shortlist for December",
        createdAt: minutesAfter(6),
      }),
    ];
    const { answer, mapping } = place({
      cards: [PRICING, EMAILS],
      stream: [FILED, ...targets],
      targets,
      labels: new Map([
        ["m-1", { conversation: "post-pricing", confidence: 0.95, provisional: false }],
      ]),
    });

    expect(mapping.errors).toEqual([]);
    expect(mapping.unplacedIds).toEqual([]);
    expect(conversationOf(mapping, "t-1")).toBe(SMALLTALK);
    expect(conversationOf(mapping, "t-2")).toBe("post-emails");
    expect(conversationOf(mapping, "t-3")).toBe("post-pricing");
    expect(conversationOf(mapping, "t-4")).toBe(conversationOf(mapping, "t-5"));
    expect(newConversationKey(conversationOf(mapping, "t-4") ?? "")).toEqual(Option.some("N1"));
    expect(mapping.output.newConversations).toEqual([
      { key: "N1", titleHint: "Offsite budget needs approval this week" },
      { key: "N2", titleHint: "E2e-unsure venue shortlist for December" },
    ]);
    expect(Array.map(answer.assignments, ({ confidence }) => confidence)).toEqual([
      0.95, 0.95, 0.95, 0.95, 0.95, 0.5,
    ]);
  });

  it("leaves a message where it is already filed, so a re-check confirms it", () => {
    const target = chatMessage({ id: "t-1", text: "e2e-unsure venue shortlist for December" });
    const { answer, mapping } = place({
      cards: [PRICING, EMAILS],
      stream: [target],
      targets: [target],
      labels: new Map([
        ["t-1", { conversation: "post-emails", confidence: 0.5, provisional: true }],
      ]),
    });

    expect(mapping.errors).toEqual([]);
    expect(answer.assignments).toEqual([
      {
        message: "M1",
        conversation: "C2",
        confidence: 0.95,
        promise: "none",
        promiseConfidence: 0.95,
      },
    ]);
  });

  it("gives the same answer to the repair prompt", () => {
    const target = chatMessage({ id: "t-1", text: "the email footer is broken" });
    const { prompt, answer } = place({ cards: [EMAILS], stream: [target], targets: [target] });
    const repaired = answerFrom({
      model: ASSIGN_MODEL,
      prompt: buildAssignRepairPrompt({ prompt, output: answer, errors: ["M1 has no placement"] }),
      schema: AssignModelOutputSchema,
    });

    expect(repaired).toEqual(answer);
  });

  it("keeps a few hundred imported messages in one conversation per topic", () => {
    const messageOf = (index: number) =>
      chatMessage({
        id: `import-${index}`,
        authorId: index % 2 === 0 ? "maya" : "kai",
        text: `${BACKFILL_TOPICS[index % BACKFILL_TOPICS.length]} #${index}`,
        createdAt: minutesAfter(index),
      });
    const batches = Array.makeBy(BACKFILL_BATCHES, (batch) =>
      Array.makeBy(BACKFILL_BATCH_SIZE, (offset) =>
        messageOf(batch * BACKFILL_BATCH_SIZE + offset),
      ),
    );
    const filed = Array.reduce(
      batches,
      { cards: Array.empty<CandidateCard>(), topics: new Map<string, string>() },
      ({ cards, topics }, targets) => {
        const { mapping } = place({ cards, stream: targets, targets });
        const opened = Array.map(mapping.output.newConversations, ({ key, titleHint }) =>
          liveCard({ id: `post-${cards.length}-${key}`, title: titleHint }),
        );
        const postOf = (conversation: string) =>
          Option.match(newConversationKey(conversation), {
            onNone: () => conversation,
            onSome: (key) => `post-${cards.length}-${key}`,
          });

        expect(mapping.errors).toEqual([]);
        expect(mapping.output.assignments).toHaveLength(BACKFILL_BATCH_SIZE);

        return {
          cards: [...cards, ...opened],
          topics: new Map([
            ...topics,
            ...Array.map(
              mapping.output.assignments,
              ({ messageId, conversation }) => [messageId, postOf(conversation)] as const,
            ),
          ]),
        };
      },
    );
    const postsByTopic = Array.map(BACKFILL_TOPICS, (_, topic) =>
      Array.dedupe(
        Array.filterMap(Array.fromIterable(filed.topics), ([messageId, post]) =>
          Number(messageId.slice("import-".length)) % BACKFILL_TOPICS.length === topic
            ? Option.some(post)
            : Option.none(),
        ),
      ),
    );

    expect(filed.topics.size).toBe(BACKFILL_BATCHES * BACKFILL_BATCH_SIZE);
    expect(filed.cards).toHaveLength(BACKFILL_TOPICS.length);
    expect(Array.every(postsByTopic, (posts) => posts.length === 1)).toBe(true);
  });

  it("refuses an assign prompt it cannot read, by name", () => {
    expect(
      refusalFrom({
        model: ASSIGN_MODEL,
        prompt: "File these messages.",
        schema: AssignModelOutputSchema,
      }),
    ).toEqual({
      status: 400,
      message:
        'The e2e model recognised assign but could not read its prompt: no "## Chat" lines or no aliases under "## Place these messages"',
    });
  });
});
