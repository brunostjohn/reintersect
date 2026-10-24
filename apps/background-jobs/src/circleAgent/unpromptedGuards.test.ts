import type { Tool } from "ai";
import type { MakeOutcomeToolsOptions } from "./outcomeTools";
import { describe, expect, it } from "@effect/vitest";
import {
  documentNode,
  getMentionedPersonIds,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Order } from "effect";
import { CITATION_QUIET_MESSAGE, citationMissingMessage } from "./citationGuard";
import { CircleAgentChoice, makeOutcomeTools, outcomeToolNames } from "./outcomeTools";
import { limitPersonMentions } from "./replyMentions";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const SOURCE = "https://app.test/circles/billing/conversations/post-9";

const optionsFor = (overrides: Partial<MakeOutcomeToolsOptions> = {}): MakeOutcomeToolsOptions => ({
  mode: "watch",
  decisions: true,
  handoff: "ready",
  emoji: { cap: 0, usable: [] },
  limitReached: Effect.succeed(false),
  request: "",
  requestAsks: false,
  requestNamesAgents: [],
  citations: [SOURCE],
  ...overrides,
});

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

const sortedNames = (tools: object) => Array.sort(Object.keys(tools), Order.string);

describe("unprompted outcomes", () => {
  it.each(["proactive", "routine", "watch"] as const)(
    "offers a %s turn only Reply and StayQuiet, even with runs and decisions available",
    (mode) => {
      expect(
        outcomeToolNames({ mode, decisions: true, handoff: "ready", memberSubscription: true }),
      ).toEqual(["Reply", "StayQuiet"]);
    },
  );

  it("offers an overlap turn only OpenSharedConversation and StayQuiet", () => {
    expect(
      outcomeToolNames({
        mode: "overlap",
        decisions: true,
        handoff: "ready",
        memberSubscription: true,
      }),
    ).toEqual(["OpenSharedConversation", "StayQuiet"]);
  });

  it("drops StartRun and StartChat when the member has no personal subscription", () => {
    expect(
      outcomeToolNames({
        mode: "explicit",
        decisions: true,
        handoff: "ready",
        memberSubscription: false,
      }),
    ).toEqual(["Reply", "React", "StartDecision"]);
  });

  it.effect("builds only the offered tools for an unprompted turn", () =>
    Effect.gen(function* () {
      const { tools } = yield* makeOutcomeTools(optionsFor({ mode: "overlap" }));

      expect(sortedNames(tools)).toStrictEqual(["OpenSharedConversation", "StayQuiet"]);
    }),
  );
});

describe("citation guard", () => {
  it.effect("refuses an uncited reply once, then ends the turn quietly", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      const first = yield* callTool(tools.Reply, { message: "Mia opened something like this." });
      const second = yield* callTool(tools.Reply, { message: "Mia opened something similar." });

      expect(first).toEqual({ recorded: false, message: citationMissingMessage("Reply") });
      expect(second).toEqual({ recorded: true, message: CITATION_QUIET_MESSAGE });
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.StayQuiet()));
    }),
  );

  it.effect("records a reply that links one of the sources", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());
      const message = `Mia is on the [billing export](${SOURCE}) already.`;

      const result = yield* callTool(tools.Reply, { message });

      expect(result).toMatchObject({ recorded: true });
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message })));
    }),
  );

  it.effect("guards the shared conversation opener the same way", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ mode: "overlap" }));
      const opener = `Both sides are on the export. See [the billing side](${SOURCE}).`;

      const missed = yield* callTool(tools.OpenSharedConversation, {
        title: "Billing export",
        opener: "Both sides are on the export.",
      });
      const cited = yield* callTool(tools.OpenSharedConversation, {
        title: "Billing export",
        opener,
      });

      expect(missed).toEqual({
        recorded: false,
        message: citationMissingMessage("OpenSharedConversation"),
      });
      expect(cited).toMatchObject({ recorded: true });
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.OpenSharedConversation({ title: "Billing export", opener })),
      );
    }),
  );

  it.effect("never asks for a citation when the lane needs none", () =>
    Effect.gen(function* () {
      const { tools } = yield* makeOutcomeTools(
        optionsFor({ mode: "proactive", citations: undefined }),
      );

      expect(
        yield* callTool(tools.Reply, { message: "Theo has the rollback plan." }),
      ).toMatchObject({ recorded: true });
    }),
  );
});

describe("limitPersonMentions", () => {
  const document = documentNode([
    paragraphNode([
      personMentionNode("member-theo", "Theo"),
      textNode(" and "),
      personMentionNode("member-mia", "Mia"),
      textNode(" and "),
      personMentionNode("member-ana", "Ana"),
      textNode(" and "),
      personMentionNode("member-outsider", "Outsider"),
    ]),
  ]);

  it("keeps only allowed people, up to the cap, and leaves the rest as names", () => {
    const limited = limitPersonMentions(document, {
      allowedMemberIds: ["member-theo", "member-mia", "member-ana"],
      cap: 2,
    });

    expect(getMentionedPersonIds(limited)).toStrictEqual(["member-theo", "member-mia"]);
    expect(JSON.stringify(limited)).toContain("Outsider");
    expect(JSON.stringify(limited)).toContain("Ana");
  });

  it("drops every mention when nobody may be brought in", () => {
    const limited = limitPersonMentions(document, { allowedMemberIds: [], cap: 2 });

    expect(getMentionedPersonIds(limited)).toStrictEqual([]);
  });
});
