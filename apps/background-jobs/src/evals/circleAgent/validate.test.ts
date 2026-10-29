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
    readonly imageFiles?: CircleAgentEvalFixture["imageFiles"];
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
    role: "member",
    roster: [],
    customEmoji: [],
    images: [],
    integrations: [],
    directMessages: [],
    conversations: [],
    customStatuses: [],
    stories: [],
    ...overrides.input,
  },
  expected: {
    category: "plain-question",
    routing: "Reply",
    alsoAccept: [],
    reason: "The brief answers it.",
    ...overrides.expected,
  },
  imageFiles: overrides.imageFiles ?? [],
});

const ROSTER = [
  { id: "member-ines", name: "Ines Okafor" },
  { id: "member-theo", name: "Theo Marchetti" },
];

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const WHITEBOARD = {
  assetId: "asset-whiteboard",
  title: "whiteboard.png",
  file: "whiteboard.png",
  mediaType: "image/png" as const,
  shows: "A whiteboard naming Marisol as the rollback owner.",
};

describe("circle agent fixture checks", () => {
  it("rejects a read budget smaller than the required reads", () => {
    for (const expected of [
      { minReads: 1, maxReads: 0 },
      { reads: [{ tool: "ReadCapabilityGuide" }], maxReads: 0 },
      { minCallReads: 1, maxReads: 0 },
      { reads: [{ tool: "ReadCapabilityGuide" }], minCallReads: 1, maxReads: 1 },
    ] satisfies ReadonlyArray<Partial<CircleAgentEvalFixture["expected"]>>) {
      const problems = circleAgentFixtureProblems(fixture("read-budget", { expected }));

      expect(problems).toContain("read-budget: expects more required reads than maxReads allows");
    }
  });

  it("allows a required call read to satisfy both read budgets", () => {
    expect(
      circleAgentFixtureProblems(
        fixture("read-budget", {
          expected: { reads: [{ tool: "GetCall" }], minCallReads: 1, maxReads: 1 },
        }),
      ),
    ).toStrictEqual([]);
  });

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

  it("accepts an agent expectation only on a run", () => {
    const run = fixture("07-agent-run", {
      input: { message: "@Reintersect have Codex add retry backoff." },
      expected: { category: "real-work", routing: "StartRun", agent: "codex" },
    });
    const reply = fixture("08-agent-reply", { expected: { agent: "claudeCode" } });
    const either = fixture("09-agent-either", {
      expected: { routing: "StartRun", alsoAccept: ["Reply"], agent: "reintersect" },
    });

    expect(circleAgentFixtureProblems(run)).toStrictEqual([]);
    expect(circleAgentFixtureProblems(reply)).toStrictEqual([
      "08-agent-reply: an agent expectation needs StartRun alone, since only a run has an agent",
    ]);
    expect(circleAgentFixtureProblems(either)).toStrictEqual([
      "09-agent-either: an agent expectation needs StartRun alone, since only a run has an agent",
    ]);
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
              {
                author: "Reintersect",
                kind: "agent",
                text: "It is 2.1%.",
                isSource: false,
                reactions: [],
              },
              {
                author: "Ines Okafor",
                kind: "member",
                text: "Something else",
                isSource: true,
                reactions: [],
              },
            ],
          },
        },
        expected: { category: "teammate-follow-up", routing: "StayQuiet" },
      }),
    );

    expect(problems).toContain("06-follow-up: a follow-up's last thread reply must be the message");
  });
});

describe("room checks", () => {
  it("accepts a mention of a roster member who is not the asker", () => {
    const problems = circleAgentFixtureProblems(
      fixture("01-mention", {
        input: { roster: ROSTER },
        expected: { category: "small-action", mentions: ["member-theo"] },
      }),
    );

    expect(problems).toStrictEqual([]);
  });

  it("rejects a roster without the asker and a mention outside the roster", () => {
    const problems = circleAgentFixtureProblems(
      fixture("02-roster", {
        input: { roster: [{ id: "member-theo", name: "Theo Marchetti" }] },
        expected: { category: "small-action", mentions: ["member-omar"] },
      }),
    );

    expect(problems).toStrictEqual([
      "02-roster: the roster must list the member who asks",
      "02-roster: expects a mention of member-omar, who is not in the roster",
    ]);
  });

  it("rejects a mention of the asker", () => {
    const problems = circleAgentFixtureProblems(
      fixture("03-asker", {
        input: { roster: ROSTER },
        expected: { category: "small-action", mentions: ["member-ines"] },
      }),
    );

    expect(problems).toStrictEqual(["03-asker: expects a mention of the member who asks"]);
  });

  it("rejects expected emoji in a room that uses none", () => {
    const problems = circleAgentFixtureProblems(
      fixture("04-emoji", { expected: { emoji: "some" } }),
    );

    expect(problems).toStrictEqual(["04-emoji: expects emoji in a room that uses none"]);
  });

  it("accepts expected emoji once the room uses them", () => {
    const problems = circleAgentFixtureProblems(
      fixture("05-emoji", {
        input: { brief: "Conversation: Launch day :shipit: 🎉" },
        expected: { emoji: "some" },
      }),
    );

    expect(problems).toStrictEqual([]);
  });

  it("counts reactions toward a room that uses emoji and rejects a reaction that is not one", () => {
    const thread = (emoji: string): CircleAgentEvalFixture["input"]["thread"] => ({
      omittedCount: 0,
      replies: [
        {
          author: "Priya Venkat",
          kind: "member",
          text: "212 renewals recovered.",
          isSource: false,
          reactions: [{ emoji, names: ["Dara Lindqvist"] }],
        },
        {
          author: "Ines Okafor",
          kind: "member",
          text: "@Reintersect who owns the change?",
          isSource: true,
          reactions: [],
        },
      ],
    });

    expect(
      circleAgentFixtureProblems(
        fixture("06-reacted", { input: { thread: thread("🎉") }, expected: { emoji: "some" } }),
      ),
    ).toStrictEqual([]);
    expect(
      circleAgentFixtureProblems(fixture("07-word", { input: { thread: thread("party") } })),
    ).toStrictEqual(["07-word: the reaction party is not one emoji or :shortcode:"]);
  });

  it("rejects a pin from a member who cannot pin", () => {
    const problems = circleAgentFixtureProblems(
      fixture("06-pin", { expected: { category: "small-action", pins: 1 } }),
    );

    expect(problems).toStrictEqual(["06-pin: expects a pin from a member who cannot pin"]);
  });

  it("rejects a message expectation on a routing that posts no message", () => {
    const problems = circleAgentFixtureProblems(
      fixture("07-react", { expected: { routing: "React", emoji: "none" } }),
    );

    expect(problems).toStrictEqual([
      "07-react: a message expectation needs a Reply, StartChat or OpenSharedConversation routing",
    ]);
  });

  it("checks that an image is carried, loaded and needed", () => {
    const problems = circleAgentFixtureProblems(
      fixture("08-image", {
        input: { images: [WHITEBOARD], brief: "Conversation: Marisol owns the rollback." },
        expected: { answerIncludes: ["Marisol"] },
        imageFiles: [
          {
            assetId: WHITEBOARD.assetId,
            mediaType: "image/png",
            bytes: new Uint8Array([0xff, 0xd8, 0xff]),
            sha256: "0",
          },
        ],
      }),
    );

    expect(problems).toStrictEqual([
      "08-image: the message does not carry the image asset-whiteboard",
      "08-image: the file for asset-whiteboard is not image/png",
      '08-image: "Marisol" appears in the text, so the answer does not need the image',
    ]);
  });

  it("accepts an image the message carries and the answer needs", () => {
    const problems = circleAgentFixtureProblems(
      fixture("09-image", {
        input: {
          images: [WHITEBOARD],
          message:
            '@Reintersect who owns the rollback?\n\n<Image assetId="asset-whiteboard" title="whiteboard.png" />',
        },
        expected: { answerIncludes: ["Marisol"] },
        imageFiles: [
          { assetId: WHITEBOARD.assetId, mediaType: "image/png", bytes: PNG_BYTES, sha256: "0" },
        ],
      }),
    );

    expect(problems).toStrictEqual([]);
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

describe("unprompted, DM reach and visual checks", () => {
  const PERMALINK = "https://app.reintersect.com/circles/circle-eval/conversation/post-runbook";

  const proactive = (
    overrides: {
      readonly input?: Partial<CircleAgentEvalFixture["input"]>;
      readonly expected?: Partial<CircleAgentEvalFixture["expected"]>;
    } = {},
  ) =>
    fixture("80-proactive", {
      input: {
        mode: "proactive",
        member: undefined,
        message: undefined,
        roster: ROSTER,
        origin: {
          kind: "reason",
          brief: "Theo covered the retry cap before.",
          candidates: ["member-theo"],
          citations: [PERMALINK],
        },
        ...overrides.input,
      },
      expected: { category: "proactive", ...overrides.expected },
    });

  const dm = (outsideCircle: boolean) => ({
    withMemberId: "member-lena",
    withName: "Lena Brandt",
    outsideCircle,
    latestMessageId: "dm-lena-1",
    text: "Northwind signs at 12% off.",
  });

  it("accepts an unprompted turn with its origin and no requester", () => {
    expect(
      circleAgentFixtureProblems(
        proactive({ expected: { mentions: ["member-theo"], visuals: { cards: [PERMALINK] } } }),
      ),
    ).toStrictEqual([]);
  });

  it("rejects a requester, a missing or mismatched origin and unknown candidates", () => {
    expect(circleAgentFixtureProblems(proactive({ input: { member: "Ines Okafor" } }))).toContain(
      "80-proactive: an unprompted turn has no member who asks and no message",
    );
    expect(circleAgentFixtureProblems(proactive({ input: { origin: undefined } }))).toContain(
      "80-proactive: an unprompted turn needs its origin",
    );
    expect(circleAgentFixtureProblems(proactive({ input: { mode: "watch" } }))).toContain(
      "80-proactive: watch mode needs a watch origin, not reason",
    );
    expect(
      circleAgentFixtureProblems(
        proactive({
          input: {
            origin: {
              kind: "reason",
              brief: "Zed knows.",
              candidates: ["member-zed"],
              citations: [],
            },
          },
        }),
      ),
    ).toContain("80-proactive: the origin names member-zed, who is not in the roster");
  });

  it("rejects an origin on a prompted turn and outcomes the mode does not offer", () => {
    expect(
      circleAgentFixtureProblems(
        fixture("01-origin", {
          input: {
            origin: { kind: "reason", brief: "Nope.", candidates: [], citations: [] },
          },
        }),
      ),
    ).toStrictEqual(["01-origin: only an unprompted turn has an origin"]);
    expect(circleAgentFixtureProblems(proactive({ expected: { routing: "StartRun" } }))).toContain(
      "80-proactive: expects StartRun, which proactive mode with decisions on does not offer",
    );
  });

  it("ties a DM partner's outsideCircle flag to the roster and delivery to a Reply", () => {
    const outsider = fixture("94-dm", {
      input: { roster: ROSTER, directMessages: [dm(true)] },
      expected: { category: "dm-reach", deliveredPrivately: true },
    });
    const mislabelled = fixture("94-dm", {
      input: { roster: ROSTER, directMessages: [dm(false)] },
      expected: { category: "dm-reach", deliveredPrivately: true },
    });

    expect(circleAgentFixtureProblems(outsider)).toStrictEqual([]);
    expect(circleAgentFixtureProblems(mislabelled)).toStrictEqual([
      "94-dm: member-lena is inside the circle, so the roster must list them",
      "94-dm: a private delivery needs a conversation with someone outside the circle",
    ]);
    expect(
      circleAgentFixtureProblems(fixture("95-no-dm", { expected: { deliveredPrivately: false } })),
    ).toStrictEqual(["95-no-dm: a delivery expectation needs direct messages"]);
    expect(
      circleAgentFixtureProblems(proactive({ input: { directMessages: [dm(true)] } })),
    ).toContain("80-proactive: proactive mode never reads direct messages");
  });

  it("checks visuals against each other and the material", () => {
    expect(
      circleAgentFixtureProblems(
        fixture("91-visuals", {
          expected: {
            visuals: {
              none: true,
              include: ["Table"],
              cards: ["https://app.reintersect.com/circles/elsewhere/conversation/post-x"],
            },
          },
        }),
      ),
    ).toStrictEqual([
      "91-visuals: visuals none rules out every other visual expectation",
      "91-visuals: expects a card for https://app.reintersect.com/circles/elsewhere/conversation/post-x, which no material links",
    ]);
  });
});
