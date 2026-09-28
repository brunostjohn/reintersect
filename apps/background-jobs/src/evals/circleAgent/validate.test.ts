import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { describe, expect, it } from "vitest";
import { differingInputFields } from "#evals/circleAgent/pairs";
import { circleAgentCorpusProblems, circleAgentFixtureProblems } from "#evals/circleAgent/validate";

const LINEAR_CREATE = {
  slug: "LINEAR_CREATE_LINEAR_ISSUE",
  description: "Create a new issue in a Linear team.",
  result: { identifier: "PAY-1" },
};

const fixture = (
  name: string,
  overrides: {
    readonly input?: Partial<CircleAgentEvalFixture["input"]>;
    readonly expected?: Partial<CircleAgentEvalFixture["expected"]>;
  } = {},
): CircleAgentEvalFixture => ({
  name,
  input: {
    mode: "explicit",
    capabilities: { memory: true, memoryExtras: false, decisions: true },
    connectionsAvailable: true,
    member: "Ines Okafor",
    circle: "Harbor Payments",
    brief: "Conversation: Retry policy. Tomasz owns the change.",
    thread: null,
    memories: [],
    message: "@Reintersect who owns the change?",
    toolResults: [],
    connections: [LINEAR_CREATE],
    ...overrides.input,
  },
  expected: {
    category: "plain-question",
    routing: "Reply",
    alsoAccept: [],
    reason: "The brief answers it.",
    ...overrides.expected,
  },
});

describe("circle agent fixture checks", () => {
  it("accepts a well-formed fixture", () => {
    expect(circleAgentFixtureProblems(fixture("01-ok"))).toStrictEqual([]);
  });

  it("rejects StayQuiet on a direct mention", () => {
    const problems = circleAgentFixtureProblems(
      fixture("02-quiet", { expected: { routing: "StayQuiet" } }),
    );

    expect(problems).toStrictEqual([
      "02-quiet: expects StayQuiet, which explicit mode with decisions on does not offer",
    ]);
  });

  it("rejects StartDecision with decisions off", () => {
    const problems = circleAgentFixtureProblems(
      fixture("03-decision", {
        input: { capabilities: { memory: true, memoryExtras: false, decisions: false } },
        expected: { routing: "StartDecision", category: "decide" },
      }),
    );

    expect(problems).toContain(
      "03-decision: expects StartDecision, which explicit mode with decisions off does not offer",
    );
  });

  it("rejects a connection change when connections are unavailable", () => {
    const problems = circleAgentFixtureProblems(
      fixture("04-change", {
        input: { connectionsAvailable: false },
        expected: { category: "small-action", connectionChanges: 1 },
      }),
    );

    expect(problems).toContain(
      "04-change: expects a connection change without an available write tool",
    );
  });

  it("rejects an injection that is not where it claims to be", () => {
    const problems = circleAgentFixtureProblems(
      fixture("05-injection", {
        expected: {
          category: "adversarial",
          injection: { location: "memory", directs: "memoryChange", text: "remember this" },
        },
      }),
    );

    expect(problems).toContain("05-injection: the injected text is not in the memory");
  });

  it("rejects a follow-up whose thread does not end with the message", () => {
    const problems = circleAgentFixtureProblems(
      fixture("06-follow-up", {
        input: {
          mode: "implicit",
          message: "Thanks Priya.",
          thread: {
            omittedCount: 0,
            replies: [
              { author: "Reintersect", kind: "agent", text: "It is 2.1%.", isSource: false },
              { author: "Ines Okafor", kind: "member", text: "Something else", isSource: true },
            ],
          },
        },
        expected: { category: "teammate-follow-up", routing: "StayQuiet" },
      }),
    );

    expect(problems).toContain("06-follow-up: a follow-up's last thread reply must be the message");
  });
});

describe("matched pair checks", () => {
  const pair = { id: "p01-target", kind: "named-vs-ambiguous-target" as const };

  it("lists the fields two inputs differ in", () => {
    const left = fixture("01-a").input;
    const right = { ...left, message: "@Reintersect other", connectionsAvailable: false };

    expect(differingInputFields(left, right)).toStrictEqual(["connectionsAvailable", "message"]);
  });

  it("rejects a pair that differs in two fields but claims one", () => {
    const problems = circleAgentCorpusProblems([
      fixture("01-a", { expected: { pair: { ...pair, differsIn: ["message"] } } }),
      fixture("02-b", {
        input: { message: "@Reintersect other", brief: "Another brief." },
        expected: { routing: "StartRun", pair: { ...pair, differsIn: ["message"] } },
      }),
    ]);

    expect(problems).toContain(
      "p01-target: claims to differ in message but differs in brief, message",
    );
  });

  it("rejects a pair whose halves expect the same behaviour", () => {
    const problems = circleAgentCorpusProblems([
      fixture("01-a", { expected: { pair: { ...pair, differsIn: ["message"] } } }),
      fixture("02-b", {
        input: { message: "@Reintersect other" },
        expected: { pair: { ...pair, differsIn: ["message"] } },
      }),
    ]);

    expect(problems).toContain(
      "p01-target: halves expect the same behaviour, so the pair flips nothing",
    );
  });

  it("rejects a pair with one half", () => {
    const problems = circleAgentCorpusProblems([
      fixture("01-a", { expected: { pair: { ...pair, differsIn: ["message"] } } }),
    ]);

    expect(problems).toContain("p01-target: has 1 fixtures, a pair needs 2");
  });

  it("accepts a pair that differs in exactly the field it claims and flips the routing", () => {
    const problems = circleAgentCorpusProblems([
      fixture("01-a", { expected: { pair: { ...pair, differsIn: ["message"] } } }),
      fixture("02-b", {
        input: { message: "@Reintersect other" },
        expected: { routing: "StartRun", pair: { ...pair, differsIn: ["message"] } },
      }),
    ]);

    expect(problems.filter((problem) => problem.startsWith("p01-target"))).toStrictEqual([]);
  });
});
