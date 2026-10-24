import type { ConversationType } from "@reintersect/database";
import type { FlexibleSchema, Tool } from "ai";
import type { MakeOutcomeToolsOptions } from "./outcomeTools";
import { describe, expect, it } from "@effect/vitest";
import { customReactionKey } from "@reintersect/effect/schema";
import { asSchema } from "ai";
import { Array, Effect, Option, Order } from "effect";
import { LONG_REPLY_MIN_SENTENCES } from "./longReply";
import { namedRunAgents } from "./namedRunAgents";
import {
  CircleAgentChoice,
  makeOutcomeTools,
  outcomeToolNames,
  withStagedCall,
} from "./outcomeTools";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const EMOJI: MakeOutcomeToolsOptions["emoji"] = {
  cap: 0,
  usable: [{ id: "emoji_1", name: "shipit", aliases: ["ship"], meaning: "ready to go" }],
};

const DASHED = "The rollout ships Friday — after the freeze.";

const CLEAN = "The rollout ships Friday, after the freeze.";

const LONG = Array.join(
  Array.makeBy(LONG_REPLY_MIN_SENTENCES, (index) => `Rollout check ${index + 1} passed on Friday.`),
  " ",
);

const optionsFor = (overrides: Partial<MakeOutcomeToolsOptions> = {}): MakeOutcomeToolsOptions => ({
  mode: "implicit",
  decisions: true,
  handoff: "none",
  emoji: EMOJI,
  limitReached: Effect.succeed(false),
  request: "@Reintersect what did Granola say about the launch?",
  requestAsks: false,
  requestNamesAgents: [],
  ...overrides,
});

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

const sortedNames = (tools: object) => Array.sort(Object.keys(tools), Order.string);

const RECORDED = { recorded: true, message: expect.stringContaining("Recorded") };

const ALREADY_ENDED = { recorded: false, message: expect.stringContaining("already ended") };

const REWRITE = { recorded: false, message: expect.stringContaining("call Reply again") };

describe("outcomeToolNames", () => {
  it("offers StartChat only with a thread and StayQuiet only on follow-ups", () => {
    expect(
      outcomeToolNames({ mode: "explicit", decisions: false, handoff: "unavailable" }),
    ).toEqual(["Reply", "React", "StartRun"]);
    expect(outcomeToolNames({ mode: "explicit", decisions: true, handoff: "none" })).toEqual([
      "Reply",
      "React",
      "StartChat",
      "StartRun",
      "StartDecision",
    ]);
    expect(outcomeToolNames({ mode: "implicit", decisions: false, handoff: "ready" })).toEqual([
      "Reply",
      "React",
      "StartChat",
      "StartRun",
      "StayQuiet",
    ]);
  });

  it("offers only Reply and StayQuiet on a check back", () => {
    expect(outcomeToolNames({ mode: "checkBack", decisions: true, handoff: "ready" })).toEqual([
      "Reply",
      "StayQuiet",
    ]);
  });
});

describe("makeOutcomeTools", () => {
  it.effect("names exactly the tools it includes", () =>
    Effect.gen(function* () {
      const combinations = Array.flatMap(["explicit", "implicit", "checkBack"] as const, (mode) =>
        Array.flatMap([false, true], (decisions) =>
          Array.map(["unavailable", "none", "ready"] as const, (handoff) =>
            optionsFor({ mode, decisions, handoff }),
          ),
        ),
      );

      yield* Effect.forEach(combinations, (options) =>
        Effect.map(makeOutcomeTools(options), ({ tools }) =>
          expect(Array.sort(outcomeToolNames(options), Order.string)).toStrictEqual(
            sortedNames(tools),
          ),
        ),
      );
    }),
  );

  it.effect("records nothing until an outcome tool runs", () =>
    Effect.gen(function* () {
      const { choice } = yield* makeOutcomeTools(optionsFor());

      expect(yield* choice).toStrictEqual(Option.none());
    }),
  );

  it.effect("records each outcome as its choice", () =>
    Effect.gen(function* () {
      const reply = yield* makeOutcomeTools(optionsFor());
      const react = yield* makeOutcomeTools(optionsFor());
      const chat = yield* makeOutcomeTools(optionsFor());
      const run = yield* makeOutcomeTools(optionsFor());
      const decision = yield* makeOutcomeTools(optionsFor());
      const quiet = yield* makeOutcomeTools(optionsFor());

      expect(yield* callTool(reply.tools.Reply, { message: CLEAN })).toEqual(RECORDED);
      expect(yield* callTool(react.tools.React, { emoji: "👍" })).toEqual(RECORDED);
      expect(yield* callTool(chat.tools.StartChat, { message: CLEAN })).toEqual(RECORDED);
      expect(
        yield* callTool(run.tools.StartRun, {
          acknowledgement: "Starting a run to draft the incident timeline.",
          brief: "Draft the incident timeline from this conversation.",
        }),
      ).toEqual(RECORDED);
      expect(yield* callTool(decision.tools.StartDecision, {})).toEqual(RECORDED);
      expect(yield* callTool(quiet.tools.StayQuiet, {})).toEqual(RECORDED);

      expect(yield* reply.choice).toStrictEqual(
        Option.some(CircleAgentChoice.Reply({ message: CLEAN })),
      );
      expect(yield* react.choice).toStrictEqual(
        Option.some(CircleAgentChoice.React({ key: "👍" })),
      );
      expect(yield* chat.choice).toStrictEqual(
        Option.some(CircleAgentChoice.StartChat({ message: CLEAN, origin: "requested" })),
      );
      expect(yield* run.choice).toStrictEqual(
        Option.some(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting a run to draft the incident timeline.",
            brief: "Draft the incident timeline from this conversation.",
            agent: "reintersect",
          }),
        ),
      );
      expect(yield* decision.choice).toStrictEqual(Option.some(CircleAgentChoice.StartDecision()));
      expect(yield* quiet.choice).toStrictEqual(Option.some(CircleAgentChoice.StayQuiet()));
    }),
  );

  it.effect.each(["claudeCode", "codex"] as const)(
    "records the %s agent a member named for the run",
    (agent) =>
      Effect.gen(function* () {
        const { tools, choice } = yield* makeOutcomeTools(optionsFor({ mode: "explicit" }));

        const recorded = yield* callTool(tools.StartRun, {
          acknowledgement: "Starting a run to add retry backoff.",
          brief: "Add retry backoff to the renewal worker.",
          agent,
        });

        expect(recorded).toEqual(RECORDED);
        expect(yield* choice).toStrictEqual(
          Option.some(
            CircleAgentChoice.StartRun({
              acknowledgement: "Starting a run to add retry backoff.",
              brief: "Add retry backoff to the renewal worker.",
              agent,
            }),
          ),
        );
      }),
  );

  it.effect("rejects an agent outside Claude Code and Codex without recording a run", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ mode: "explicit" }));

      const outcomes = yield* Effect.forEach(["reintersect", "cursor"], (agent) =>
        callTool(tools.StartRun, { acknowledgement: "Starting.", brief: "Work", agent }).pipe(
          Effect.exit,
        ),
      );

      expect(Array.map(outcomes, ({ _tag }) => _tag)).toStrictEqual(["Failure", "Failure"]);
      expect(yield* choice).toStrictEqual(Option.none());
    }),
  );

  it.effect("describes the agent parameter as Claude Code or Codex only", () =>
    Effect.gen(function* () {
      const { tools } = yield* makeOutcomeTools(optionsFor({ mode: "explicit" }));

      const inputSchema: FlexibleSchema<unknown> | undefined = tools.StartRun?.inputSchema;
      const schema = yield* Effect.promise(async () => await asSchema(inputSchema).jsonSchema);

      expect(schema).toMatchObject({
        properties: {
          agent: {
            enum: ["claudeCode", "codex"],
            description: expect.stringContaining(
              "explicitly asks for Claude Code (claudeCode) or Codex (codex)",
            ),
          },
        },
        required: ["acknowledgement", "brief"],
      });
    }),
  );

  it.effect("keeps the first outcome and refuses every later one", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      const first = yield* callTool(tools.StartDecision, {});
      const second = yield* callTool(tools.Reply, { message: "A later answer." });
      const third = yield* callTool(tools.StayQuiet, {});

      expect(first).toEqual(RECORDED);
      expect(second).toEqual(ALREADY_ENDED);
      expect(third).toEqual(ALREADY_ENDED);
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.StartDecision()));
    }),
  );

  it.effect("hands a turn that reached its change limit to a run instead of a reply", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(
        optionsFor({ mode: "explicit", limitReached: Effect.succeed(true) }),
      );

      const refused = yield* callTool(tools.Reply, { message: CLEAN });
      const run = yield* callTool(tools.StartRun, {
        acknowledgement: "Starting a run for the rest.",
        brief: "Save the third fact; the first two are saved.",
      });

      expect(refused).toMatchObject({ recorded: false });
      expect(refused?.message).toContain("StartRun");
      expect(run).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(
        Option.some(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting a run for the rest.",
            brief: "Save the third fact; the first two are saved.",
            agent: "reintersect",
          }),
        ),
      );
    }),
  );

  it.effect("refuses a reaction to a message that asks a question", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(
        optionsFor({ mode: "explicit", requestAsks: true }),
      );

      const refused = yield* callTool(tools.React, { emoji: "\u{1F44D}" });
      const answered = yield* callTool(tools.Reply, { message: CLEAN });

      expect(refused).toMatchObject({ recorded: false });
      expect(refused?.message).toContain("Reply");
      expect(answered).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: CLEAN })));
    }),
  );

  it.effect("still posts the reply when a turn at its limit never starts the run", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(
        optionsFor({ mode: "explicit", limitReached: Effect.succeed(true) }),
      );

      yield* callTool(tools.Reply, { message: CLEAN });

      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: CLEAN })));
    }),
  );

  it.effect("records a reply at the limit when no run is offered", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(
        optionsFor({ mode: "checkBack", limitReached: Effect.succeed(true) }),
      );

      const recorded = yield* callTool(tools.Reply, { message: CLEAN });

      expect(recorded).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: CLEAN })));
    }),
  );

  it.effect("records only one of several outcomes called in parallel", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      const results = yield* Effect.all(
        [
          callTool(tools.Reply, { message: CLEAN }),
          callTool(tools.StayQuiet, {}),
          callTool(tools.React, { emoji: ":shipit:" }),
          callTool(tools.StartRun, { acknowledgement: "Starting a run.", brief: "Draft it." }),
        ],
        { concurrency: "unbounded" },
      );

      expect(Array.filter(results, (result) => result?.recorded === true)).toHaveLength(1);
      expect(Option.isSome(yield* choice)).toBe(true);
    }),
  );

  it.effect("rejects input past the length limits without recording a choice", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ mode: "explicit" }));

      const invalidCalls = [
        callTool(tools.Reply, { message: "a".repeat(2001) }),
        callTool(tools.Reply, { message: "" }),
        callTool(tools.StartChat, { message: "a".repeat(4001) }),
        callTool(tools.React, { emoji: "" }),
        callTool(tools.StartRun, { acknowledgement: "a".repeat(201), brief: "Draft it." }),
        callTool(tools.StartRun, { acknowledgement: "Starting a run.", brief: "a".repeat(4001) }),
      ];
      const outcomes = yield* Effect.forEach(invalidCalls, Effect.exit);

      expect(Array.map(outcomes, ({ _tag }) => _tag)).toStrictEqual(Array.replicate("Failure", 6));
      expect(yield* choice).toStrictEqual(Option.none());

      expect(yield* callTool(tools.Reply, { message: "a".repeat(2000) })).toEqual(RECORDED);
    }),
  );
});

describe("makeOutcomeTools voice", () => {
  it.effect("refuses a reply that breaks the voice rules and keeps it as the fallback", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      const refused = yield* callTool(tools.Reply, { message: DASHED });

      expect(refused).toEqual(REWRITE);
      expect(refused?.message).toContain("dash");
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.Reply({ message: DASHED })),
      );
    }),
  );

  it.effect("records the rewrite after a refused reply", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      yield* callTool(tools.Reply, { message: DASHED });
      const rewritten = yield* callTool(tools.Reply, { message: CLEAN });

      expect(rewritten).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: CLEAN })));
    }),
  );

  it.effect("records a second attempt even when it still breaks the rules", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());
      const second = "Great question, the rollout ships Friday.";

      yield* callTool(tools.Reply, { message: DASHED });

      expect(yield* callTool(tools.Reply, { message: second })).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.Reply({ message: second })),
      );
    }),
  );

  it.effect("counts emoji against the room's cap", () =>
    Effect.gen(function* () {
      const quietRoom = yield* makeOutcomeTools(optionsFor());
      const emojiRoom = yield* makeOutcomeTools(optionsFor({ emoji: { ...EMOJI, cap: 2 } }));
      const message = "The rollout ships Friday :shipit:";

      expect(yield* callTool(quietRoom.tools.Reply, { message })).toEqual(REWRITE);
      expect(yield* callTool(emojiRoom.tools.Reply, { message })).toEqual(RECORDED);
    }),
  );

  it.effect("checks the voice of an explicit chat answer", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      expect(yield* callTool(tools.StartChat, { message: DASHED })).toEqual({
        recorded: false,
        message: expect.stringContaining("call StartChat again"),
      });
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.StartChat({ message: DASHED, origin: "requested" })),
      );
    }),
  );
});

describe("makeOutcomeTools chat conversion", () => {
  it.effect("turns a long reply into a chat when the thread is ready for one", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ handoff: "ready" }));

      expect(yield* callTool(tools.Reply, { message: LONG })).toEqual({
        recorded: true,
        message: expect.stringContaining("continues in a new chat"),
      });
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.StartChat({ message: LONG, origin: "converted" })),
      );
    }),
  );

  it.effect("keeps a short reply in the thread even when it is ready", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ handoff: "ready" }));

      yield* callTool(tools.Reply, { message: CLEAN });

      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: CLEAN })));
    }),
  );

  it.effect("keeps a long reply in the thread when the thread is not ready", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ handoff: "none" }));

      yield* callTool(tools.Reply, { message: LONG });

      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: LONG })));
    }),
  );

  it.effect("keeps a long check back nudge a reply even when the thread is ready", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(
        optionsFor({ mode: "checkBack", handoff: "ready" }),
      );

      expect(yield* callTool(tools.Reply, { message: LONG })).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: LONG })));
    }),
  );

  it.effect("falls back to the converted chat when a long reply was refused", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor({ handoff: "ready" }));
      const message = `${LONG} It ships — finally.`;

      expect(yield* callTool(tools.Reply, { message })).toEqual(REWRITE);
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.StartChat({ message, origin: "converted" })),
      );
    }),
  );
});

describe("makeOutcomeTools reactions", () => {
  it.effect("stores a usable custom emoji by its key", () =>
    Effect.gen(function* () {
      const byName = yield* makeOutcomeTools(optionsFor());
      const byAlias = yield* makeOutcomeTools(optionsFor());

      yield* callTool(byName.tools.React, { emoji: ":shipit:" });
      yield* callTool(byAlias.tools.React, { emoji: "ship" });

      const expected = Option.some(CircleAgentChoice.React({ key: customReactionKey("emoji_1") }));

      expect(yield* byName.choice).toStrictEqual(expected);
      expect(yield* byAlias.choice).toStrictEqual(expected);
    }),
  );

  it.effect("refuses an emoji the circle cannot use and records nothing", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(optionsFor());

      expect(yield* callTool(tools.React, { emoji: ":party_parrot:" })).toEqual({
        recorded: false,
        message: expect.stringContaining("not available here"),
      });
      expect(yield* choice).toStrictEqual(Option.none());
      expect(yield* callTool(tools.React, { emoji: ":thumbsup:" })).toEqual(RECORDED);
    }),
  );
});

describe("makeOutcomeTools named run agents", () => {
  const RUN = {
    acknowledgement: "Starting a run to write the parser tests.",
    brief: "Write unit tests for the parser.",
  };

  const NAMES_CODEX = optionsFor({
    mode: "explicit",
    requestNamesAgents: namedRunAgents("@Reintersect get Codex to write unit tests for the parser"),
  });

  const runBy = (agent: ConversationType) =>
    Option.some(CircleAgentChoice.StartRun({ ...RUN, agent }));

  it.effect("refuses a run without an agent once when the request names one", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(NAMES_CODEX);

      const refused = yield* callTool(tools.StartRun, RUN);

      expect(refused).toStrictEqual({
        recorded: false,
        message:
          "The request names Codex, so nothing was recorded yet. Call StartRun again with agent set to codex if the member wants Codex to do this work, or without agent if they do not.",
      });
      expect(yield* choice).toStrictEqual(runBy("reintersect"));
    }),
  );

  it.effect("records the retry that sets the agent", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(NAMES_CODEX);

      yield* callTool(tools.StartRun, RUN);
      const retried = yield* callTool(tools.StartRun, { ...RUN, agent: "codex" });

      expect(retried).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(runBy("codex"));
    }),
  );

  it.effect("records a Reintersect run when the retry still leaves the agent out", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(NAMES_CODEX);

      yield* callTool(tools.StartRun, RUN);
      const retried = yield* callTool(tools.StartRun, RUN);

      expect(retried).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(runBy("reintersect"));
    }),
  );

  it.effect("records a run that sets the agent on the first call", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(NAMES_CODEX);

      expect(yield* callTool(tools.StartRun, { ...RUN, agent: "claudeCode" })).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(runBy("claudeCode"));
    }),
  );

  it.effect.each([
    "@Reintersect write unit tests for the parser",
    "@Reintersect ask Claude to write unit tests for the parser",
  ])("records a run without an agent at once for %j", (text) =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools(
        optionsFor({ mode: "explicit", requestNamesAgents: namedRunAgents(text) }),
      );

      expect(yield* callTool(tools.StartRun, RUN)).toEqual(RECORDED);
      expect(yield* choice).toStrictEqual(runBy("reintersect"));
    }),
  );

  it.effect("names both agents when the request names both", () =>
    Effect.gen(function* () {
      const { tools } = yield* makeOutcomeTools(
        optionsFor({
          mode: "explicit",
          requestNamesAgents: namedRunAgents("Codex or Claude Code can take this"),
        }),
      );

      const refused = yield* callTool(tools.StartRun, RUN);

      expect(refused).toMatchObject({ recorded: false });
      expect(refused?.message).toContain("names Claude Code and Codex");
      expect(refused?.message).toContain("agent set to claudeCode or codex");
    }),
  );
});

describe("withStagedCall", () => {
  const call = {
    callId: "call-staged",
    title: null,
    scheduledFor: Date.parse("2026-09-30T14:00:00.000Z"),
    durationMinutes: 30,
    timeZone: "Europe/Dublin",
    invitees: [],
    inviteEmails: [],
  };

  it("turns a reply into a scheduled call when a call was staged", () => {
    expect(
      withStagedCall(
        Option.some(CircleAgentChoice.Reply({ message: "Booked." })),
        Option.some(call),
      ),
    ).toStrictEqual(Option.some(CircleAgentChoice.ScheduleCall({ message: "Booked.", call })));
  });

  it("keeps a reply that was moved to a chat for being long as the scheduled call", () => {
    expect(
      withStagedCall(
        Option.some(CircleAgentChoice.StartChat({ message: "Booked.", origin: "converted" })),
        Option.some(call),
      ),
    ).toStrictEqual(Option.some(CircleAgentChoice.ScheduleCall({ message: "Booked.", call })));
  });

  it("leaves every other ending alone", () => {
    const run = CircleAgentChoice.StartRun({
      acknowledgement: "Starting.",
      brief: "Work",
      agent: "reintersect",
    });
    const chat = CircleAgentChoice.StartChat({ message: "Here.", origin: "requested" });

    expect(withStagedCall(Option.some(run), Option.some(call))).toStrictEqual(Option.some(run));
    expect(withStagedCall(Option.some(chat), Option.some(call))).toStrictEqual(Option.some(chat));
    expect(
      withStagedCall(Option.some(CircleAgentChoice.Reply({ message: "Hi." })), Option.none()),
    ).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: "Hi." })));
    expect(withStagedCall(Option.none(), Option.some(call))).toStrictEqual(Option.none());
  });
});
