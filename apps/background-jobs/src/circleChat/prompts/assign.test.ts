import type { StatusSet } from "@reintersect/chat-structuring/contract";
import type { MessageLabel } from "@reintersect/chat-structuring/rules";
import type { AssignPromptRequest } from "#circleChat/prompts/assign";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { fromAssignAliases } from "#circleChat/prompts/aliases";
import {
  buildAssignPrompt,
  buildAssignRepairPrompt,
  STRUCTURING_ASSIGN_PROMPT_VERSION,
} from "#circleChat/prompts/assign";
import { BASE_MS, candidateCard, chatMessage, minutesAfter } from "#circleChat/testFixtures";

const stream = [
  chatMessage({ id: "m-1", text: "shipping the pricing page friday?", createdAt: minutesAfter(0) }),
  chatMessage({ id: "m-2", authorId: "kai", text: "lol", createdAt: minutesAfter(1) }),
  chatMessage({
    id: "m-3",
    authorId: "kai",
    text: "yes, copy is ready",
    replyToId: "m-1",
    createdAt: minutesAfter(2),
  }),
  chatMessage({ id: "m-4", text: "new idea: dark mode for emails", createdAt: minutesAfter(3) }),
  chatMessage({ id: "m-5", authorId: "kai", text: "and a digest too", createdAt: minutesAfter(4) }),
];

const labels = new Map<string, MessageLabel>([
  ["m-1", { conversation: "post-pricing", confidence: 0.9, provisional: false }],
  ["m-2", { conversation: "smalltalk", confidence: 0.8, provisional: true }],
  ["m-3", { conversation: "post-pricing", confidence: 0.6, provisional: true }],
]);

const request: AssignPromptRequest = {
  atMs: BASE_MS + 5 * 60_000,
  cards: [
    candidateCard({
      id: "post-pricing",
      title: "Pricing page launch",
      participants: [{ id: "maya", messageCount: 2, lastAt: minutesAfter(0) }],
    }),
    candidateCard({
      id: "post-emails",
      title: "Email templates",
      lastActivityAt: "2026-10-07T09:00:00.000Z",
      candidateSource: "retrieved",
      retrievalRank: 0,
    }),
  ],
  stream,
  targets: [
    stream[3] ?? chatMessage({ id: "missing" }),
    stream[4] ?? chatMessage({ id: "missing" }),
  ],
  lookahead: [chatMessage({ id: "m-6", text: "sounds good", createdAt: minutesAfter(6) })],
  labels,
};

const people = { maya: "Maya", kai: "Kai" };

const options = { request, people, statuses: Option.none<StatusSet>() };

describe("buildAssignPrompt", () => {
  it("lays out instructions, cards, stream, targets and lookahead in that order", () => {
    const { prompt } = buildAssignPrompt(options);
    const order = [
      "You file a team's group chat",
      "## Conversations",
      "## Chat",
      "## Place these messages",
      "## Later messages",
    ].map((marker) => prompt.indexOf(marker));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(STRUCTURING_ASSIGN_PROMPT_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
  });

  it("speaks only in aliases and shows current labels", () => {
    const { prompt, aliases } = buildAssignPrompt(options);

    expect(prompt).not.toContain("post-pricing");
    expect(prompt).not.toContain("m-3");
    expect(prompt).toContain("[C1] Pricing page launch");
    expect(prompt).toContain("[C2] Email templates");
    expect(prompt).toContain("last active 3 days ago");
    expect(prompt).toContain("M1 2026-10-10 09:00 Maya [C1]: shipping the pricing page friday?");
    expect(prompt).toContain("M2 2026-10-10 09:01 Kai [smalltalk]: lol");
    expect(prompt).toContain("M3 2026-10-10 09:02 Kai (replying to M1) [C1, unsure]");
    expect(prompt).toContain("M4 2026-10-10 09:03 Maya [unfiled]");
    expect(prompt).toContain("## Place these messages\nM4, M5");
    expect(prompt).toContain("L1 2026-10-10 09:06 Maya [unfiled]: sounds good");
    expect(aliases.targets).toEqual(["M4", "M5"]);
    expect(aliases.cards.get("C2")).toBe("post-emails");
    expect(aliases.messages.get("L1")).toBe("m-6");
  });

  it("names people and statuses the way training serialises them", () => {
    const { prompt } = buildAssignPrompt({
      request: {
        ...request,
        cards: [
          candidateCard({
            id: "post-pricing",
            title: "Pricing page launch",
            status: "status-launching",
            participants: [{ id: "maya", messageCount: 2, lastAt: minutesAfter(0) }],
            waitingOn: ["kai"],
          }),
        ],
      },
      people,
      statuses: Option.some({
        statuses: [{ id: "status-launching", label: "Launching", phase: "doing" }],
      }),
    });

    expect(prompt).toContain("status: Launching");
    expect(prompt).toContain("participants: Maya (2)");
    expect(prompt).toContain("waiting on: Kai");
    expect(prompt).not.toContain("status-launching");
  });

  it("asks for promise acts only when they are on, and otherwise keeps the rest of the prompt", () => {
    const withActs = buildAssignPrompt(options).prompt;
    const placementOnly = buildAssignPrompt({ ...options, promiseActs: false }).prompt;

    expect(withActs).toContain("Also say what each message to place does to a promise");
    expect(placementOnly).not.toContain("promise");
    expect(placementOnly.slice(placementOnly.indexOf("## Conversations"))).toBe(
      withActs.slice(withActs.indexOf("## Conversations")),
    );
  });

  it("is stable for the same request", () => {
    expect(buildAssignPrompt(options).prompt).toBe(buildAssignPrompt(options).prompt);
  });

  it("keeps the cached prefix when only the targets change", () => {
    const first = buildAssignPrompt(options).prompt;
    const second = buildAssignPrompt({
      ...options,
      request: { ...request, targets: request.targets.slice(0, 1) },
    }).prompt;
    const prefix = first.slice(0, first.indexOf("## Place these messages"));

    expect(second.startsWith(prefix)).toBe(true);
  });

  it("splits the prompt for caching after the conversations, before the chat", () => {
    const { prompt, parts } = buildAssignPrompt(options);

    expect(`${parts.prefix}${parts.suffix}`).toBe(prompt);
    expect(parts.prefix).toContain("## Conversations");
    expect(parts.prefix).not.toContain("## Chat");
    expect(parts.suffix.startsWith("\n\n## Chat\n")).toBe(true);
  });
});

describe("fromAssignAliases", () => {
  const { aliases } = buildAssignPrompt(options);

  it("maps aliases to ids and ties targets to one new conversation", () => {
    const mapped = fromAssignAliases(
      {
        assignments: [
          {
            message: "M4",
            conversation: "N1",
            confidence: 0.82,
            promise: "none",
            promiseConfidence: 0.9,
          },
          {
            message: "M5",
            conversation: "N1",
            confidence: 0.64,
            promise: "none",
            promiseConfidence: 0.9,
          },
        ],
        newConversations: [{ key: "N1", titleHint: "Dark mode emails" }],
      },
      aliases,
    );

    expect(mapped).toEqual({
      output: {
        assignments: [
          { messageId: "m-4", conversation: "new:N1", confidence: 0.82 },
          { messageId: "m-5", conversation: "new:N1", confidence: 0.64 },
        ],
        newConversations: [{ key: "N1", titleHint: "Dark mode emails" }],
      },
      errors: [],
      unplacedIds: [],
    });
  });

  it("maps cards and small talk", () => {
    const mapped = fromAssignAliases(
      {
        assignments: [
          {
            message: "M4",
            conversation: "C2",
            confidence: 0.9,
            promise: "none",
            promiseConfidence: 0.9,
          },
          {
            message: "M5",
            conversation: "SmallTalk",
            confidence: 0.7,
            promise: "none",
            promiseConfidence: 0.9,
          },
        ],
        newConversations: [{ key: "N9", titleHint: "unused" }],
      },
      aliases,
    );

    expect(mapped.output).toEqual({
      assignments: [
        { messageId: "m-4", conversation: "post-emails", confidence: 0.9 },
        { messageId: "m-5", conversation: "smalltalk", confidence: 0.7 },
      ],
      newConversations: [],
    });
    expect(mapped.errors).toEqual([]);
  });

  it("reports every invalid assignment and leaves those messages unplaced", () => {
    const mapped = fromAssignAliases(
      {
        assignments: [
          {
            message: "M1",
            conversation: "C1",
            confidence: 0.9,
            promise: "none",
            promiseConfidence: 0.9,
          },
          {
            message: "M4",
            conversation: "C7",
            confidence: 0.9,
            promise: "none",
            promiseConfidence: 0.9,
          },
          {
            message: "M5",
            conversation: "C1",
            confidence: 1.4,
            promise: "none",
            promiseConfidence: 0.9,
          },
          {
            message: "M5",
            conversation: "N2",
            confidence: 0.8,
            promise: "none",
            promiseConfidence: 0.9,
          },
        ],
        newConversations: [],
      },
      aliases,
    );

    expect(mapped.output.assignments).toEqual([
      { messageId: "m-5", conversation: "new:N2", confidence: 0.8 },
    ]);
    expect(mapped.unplacedIds).toEqual(["m-4"]);
    expect(mapped.errors).toEqual([
      "M1 isn't in the list to place",
      "C7 isn't a listed conversation, a new N<n> or smalltalk",
      "M5 needs a confidence from 0 to 1",
      "M4 has no placement",
      "N2 needs a titleHint in newConversations",
    ]);
  });

  it("builds a repair prompt that repeats the request and lists the problems", () => {
    const { prompt } = buildAssignPrompt(options);
    const repair = buildAssignRepairPrompt({
      prompt,
      output: { assignments: [], newConversations: [] },
      errors: ["M4 has no placement"],
    });

    expect(repair.startsWith(prompt)).toBe(true);
    expect(repair).toContain("- M4 has no placement");
  });
});
