import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { ScopedOpenPromise } from "./structure.ts";
import type { DmPair, DmPairStateSnapshot } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { deriveWaitingOn } from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import {
  actOverDm,
  agreementStateOf,
  dmSettledPrompt,
  partnerOf,
  promiseChunks,
  promiseTargets,
  scopedPromiseTargets,
  waitingTransitions,
} from "./structure.ts";

const ANA = "mem_ana";

const KAI = "mem_kai";

const PAIR: DmPair = {
  memberAId: ANA,
  memberBId: KAI,
  organizationId: "org_1",
  pairKey: "mem_ana:mem_kai",
};

const EMPTY_STATE: DmPairStateSnapshot = {
  id: "",
  waitingOnMemberIds: [],
  waitingEvidenceMessageIds: [],
  waitingSince: Option.none(),
  agreedMessageId: null,
  agreedAtMs: null,
  agreedClearedAtMs: Option.none(),
  settledAskAtMs: Option.none(),
  settledHeardThroughMs: Option.none(),
  promisesThroughAt: Option.none(),
  promisesThroughId: Option.none(),
  revision: 0,
};

interface MessageOptions {
  readonly id: string;
  readonly authorId: string;
  readonly text: string;
  readonly minute: number;
}

const message = ({ id, authorId, text, minute }: MessageOptions): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(Date.UTC(2026, 9, 12, 9, minute)).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

describe("partnerOf", () => {
  it("names the other member of the pair", () => {
    expect(partnerOf(PAIR, ANA)).toBe(KAI);
    expect(partnerOf(PAIR, KAI)).toBe(ANA);
  });
});

describe("actOverDm", () => {
  it("addresses an unaddressed question to the other person", () => {
    const acted = actOverDm(
      [
        message({
          id: "m1",
          authorId: ANA,
          text: "Can you send me the deck before Friday?",
          minute: 0,
        }),
      ],
      PAIR,
    );

    expect(Array.map(acted, ({ addressedTo }) => addressedTo)).toStrictEqual([[KAI]]);
  });

  it("never addresses anyone outside the pair", () => {
    const acted = actOverDm(
      [
        {
          ...message({ id: "m1", authorId: ANA, text: "@Lee what do you think?", minute: 0 }),
          mentions: ["mem_lee"],
        },
      ],
      PAIR,
    );

    expect(Array.flatMap(acted, ({ addressedTo }) => addressedTo)).not.toContain("mem_lee");
  });

  it("finds who owes a reply from an open question", () => {
    const acted = actOverDm(
      [
        message({ id: "m1", authorId: ANA, text: "Morning!", minute: 0 }),
        message({
          id: "m2",
          authorId: ANA,
          text: "Which venue did you book for the offsite?",
          minute: 1,
        }),
      ],
      PAIR,
    );

    expect(deriveWaitingOn(acted).waitingOn).toStrictEqual([KAI]);
  });

  it("clears the wait once the other person answers", () => {
    const acted = actOverDm(
      [
        message({
          id: "m1",
          authorId: ANA,
          text: "Which venue did you book for the offsite?",
          minute: 0,
        }),
        message({
          id: "m2",
          authorId: KAI,
          text: "The one by the river, booked it yesterday",
          minute: 2,
        }),
      ],
      PAIR,
    );

    expect(deriveWaitingOn(acted).waitingOn).toStrictEqual([]);
  });
});

describe("agreementStateOf", () => {
  it("reads an uncleared Agreed flag as the agreed phase", () => {
    const state = agreementStateOf({ ...EMPTY_STATE, agreedMessageId: "m3", agreedAtMs: 1000 }, []);

    expect(state.state.phase).toBe("agreed");
    expect(Option.isNone(state.cleared)).toBe(true);
  });

  it("reads a dismissed Agreed flag as discussing, with the clear recorded", () => {
    const state = agreementStateOf(
      {
        ...EMPTY_STATE,
        agreedMessageId: "m3",
        agreedAtMs: 1000,
        agreedClearedAtMs: Option.some(2000),
      },
      [],
    );

    expect(state.state.phase).toBe("discussing");
    expect(state.cleared).toStrictEqual(Option.some({ atMs: 2000, evidenceAtMs: 2000 }));
  });
});

describe("waitingTransitions", () => {
  it("promotes a newly waiting member once per evidence message", () => {
    const evidence = [{ personId: KAI, messageIds: ["m2"] as const }];
    const lastMessage = Option.some(
      message({ id: "m2", authorId: ANA, text: "Did it ship?", minute: 1 }),
    );

    const fresh = waitingTransitions({ pair: PAIR, previous: EMPTY_STATE, evidence, lastMessage });
    const repeat = waitingTransitions({
      pair: PAIR,
      previous: { ...EMPTY_STATE, waitingOnMemberIds: [KAI], waitingEvidenceMessageIds: ["m2"] },
      evidence,
      lastMessage,
    });

    expect(fresh.marks).toStrictEqual([
      { memberId: KAI, partnerMemberId: ANA, evidenceMessageId: "m2" },
    ]);
    expect(repeat.marks).toStrictEqual([]);
    expect(fresh.clears).toStrictEqual([]);
  });

  it("clears the DM for the recipient when the last message waits on nobody", () => {
    const transitions = waitingTransitions({
      pair: PAIR,
      previous: EMPTY_STATE,
      evidence: [],
      lastMessage: Option.some(message({ id: "m3", authorId: KAI, text: "Thanks!", minute: 3 })),
    });

    expect(transitions.clears).toStrictEqual([
      { memberId: ANA, partnerMemberId: KAI, throughAt: Date.UTC(2026, 9, 12, 9, 3) },
    ]);
  });
});

const NOTHING_OPEN = {
  cursor: Option.none(),
  open: [],
  conversationOf: {},
  changeGate: "cue" as const,
};

const targetIds = (targets: ReadonlyArray<{ readonly message: ChatMessage }>) =>
  Array.map(targets, ({ message: target }) => target.id);

const openPromise = (overrides: Partial<ScopedOpenPromise> = {}): ScopedOpenPromise => ({
  alias: "P1",
  ownerId: KAI,
  counterpartIds: [ANA],
  text: "Send the contract to Ana",
  dueAt: null,
  saidAt: new Date(Date.UTC(2026, 9, 11, 9, 0)).toISOString(),
  conversationId: null,
  ...overrides,
});

describe("promiseTargets", () => {
  const acted = actOverDm(
    [
      message({ id: "m1", authorId: ANA, text: "Can you send the contract?", minute: 0 }),
      message({ id: "m2", authorId: KAI, text: "I'll send it over by Friday", minute: 1 }),
      message({ id: "m3", authorId: ANA, text: "Great, thanks", minute: 2 }),
    ],
    PAIR,
  );

  it("sends only commitments, each with the messages before it as context", () => {
    const targets = promiseTargets({ acted, ...NOTHING_OPEN });

    expect(targetIds(targets)).toStrictEqual(["m2"]);
    expect(Array.map(targets[0]?.context ?? [], ({ id }) => id)).toStrictEqual(["m1"]);
    expect(targets[0]?.canChange).toStrictEqual([]);
  });

  it("skips commitments the cursor already covers", () => {
    const cursor = Option.some({ at: new Date(Date.UTC(2026, 9, 12, 9, 1)), id: "m2" });

    expect(promiseTargets({ acted, ...NOTHING_OPEN, cursor })).toStrictEqual([]);
  });

  it("gives a commitment up to twelve earlier messages as context", () => {
    const earlier = Array.makeBy(15, (index) =>
      message({ id: `e${index + 1}`, authorId: ANA, text: `note ${index + 1}`, minute: index }),
    );
    const promised = message({
      id: "p1",
      authorId: KAI,
      text: "I'll send it over by Friday",
      minute: 20,
    });
    const [target] = promiseTargets({
      acted: actOverDm([...earlier, promised], PAIR),
      ...NOTHING_OPEN,
    });

    expect(Array.map(target?.context ?? [], ({ id }) => id)).toStrictEqual(
      Array.makeBy(12, (index) => `e${index + 4}`),
    );
  });

  it("takes a circle chat commitment's context from its own conversation", () => {
    const lines = [
      message({ id: "c1", authorId: ANA, text: "Can you send Lee the contract?", minute: 0 }),
      message({ id: "c2", authorId: ANA, text: "lunch at one?", minute: 1 }),
      message({ id: "c3", authorId: KAI, text: "I'll send it over by Friday", minute: 2 }),
    ];
    const [target] = promiseTargets({
      acted: actOverDm(lines, PAIR),
      ...NOTHING_OPEN,
      conversationOf: { c1: "post-1", c2: "post-2", c3: "post-1" },
    });

    expect(Array.map(target?.context ?? [], ({ id }) => id)).toStrictEqual(["c1"]);
  });
});

describe("promiseTargets for lines that could change a promise", () => {
  const takenBack = [
    message({ id: "m1", authorId: KAI, text: "I'll take the onboarding call tomorrow", minute: 0 }),
    message({ id: "m2", authorId: ANA, text: "thanks!", minute: 1 }),
    message({ id: "m3", authorId: KAI, text: "scratch that, I'm double booked", minute: 2 }),
  ];

  it("sends the owner's later line when it has a change cue and no commitment phrase", () => {
    expect(
      targetIds(promiseTargets({ acted: actOverDm(takenBack, PAIR), ...NOTHING_OPEN })),
    ).toStrictEqual(["m1", "m3"]);
  });

  it("doesn't send the same line from someone with nothing to change", () => {
    const alone = [
      message({ id: "m3", authorId: KAI, text: "scratch that, wrong chat", minute: 2 }),
    ];

    expect(promiseTargets({ acted: actOverDm(alone, PAIR), ...NOTHING_OPEN })).toStrictEqual([]);
  });

  it("sends it when the owner's promise is a stored one, and says which it may change", () => {
    const later = [
      message({ id: "m9", authorId: KAI, text: "actually Monday instead", minute: 30 }),
      message({ id: "m10", authorId: ANA, text: "actually let's talk tomorrow", minute: 31 }),
    ];
    const targets = promiseTargets({
      acted: actOverDm(later, PAIR),
      cursor: Option.none(),
      changeGate: "cue",
      open: [openPromise()],
      conversationOf: {},
    });

    expect(targetIds(targets)).toStrictEqual(["m9"]);
    expect(targets[0]?.canChange).toStrictEqual(["P1"]);
    expect(targets[0]?.canRelease).toStrictEqual([]);
  });

  it("doesn't treat a day or a time on its own as a change", () => {
    const chatter = [
      message({ id: "m9", authorId: KAI, text: "see you Monday at 3pm", minute: 30 }),
    ];

    expect(
      promiseTargets({
        acted: actOverDm(chatter, PAIR),
        cursor: Option.none(),
        changeGate: "cue",
        open: [openPromise()],
        conversationOf: {},
      }),
    ).toStrictEqual([]);
  });

  it("sends the other person's release, and the owner's answer to it", () => {
    const released = [
      message({ id: "m1", authorId: KAI, text: "I'll dig the brochure out today", minute: 0 }),
      message({ id: "m2", authorId: ANA, text: "no need any more, found it", minute: 1 }),
      message({ id: "m3", authorId: KAI, text: "ok great", minute: 2 }),
    ];

    expect(
      targetIds(promiseTargets({ acted: actOverDm(released, PAIR), ...NOTHING_OPEN })),
    ).toStrictEqual(["m1", "m2", "m3"]);
  });

  it("doesn't send a line that only eases the timing", () => {
    const eased = [
      message({ id: "m1", authorId: KAI, text: "I'll send the deck tonight", minute: 0 }),
      message({ id: "m2", authorId: ANA, text: "no need to rush", minute: 1 }),
      message({ id: "m3", authorId: ANA, text: "I don't need it today", minute: 2 }),
    ];

    expect(
      targetIds(promiseTargets({ acted: actOverDm(eased, PAIR), ...NOTHING_OPEN })),
    ).toStrictEqual(["m1"]);
  });

  it("sends a line that drops the thing or only part of it, and leaves that call to the model", () => {
    const dropped = [
      message({ id: "m1", authorId: KAI, text: "I'll send the deck tonight", minute: 0 }),
      message({ id: "m2", authorId: ANA, text: "don't bother with the cover page", minute: 1 }),
      message({ id: "m3", authorId: ANA, text: "we don't need that anymore", minute: 2 }),
    ];

    expect(
      targetIds(promiseTargets({ acted: actOverDm(dropped, PAIR), ...NOTHING_OPEN })),
    ).toStrictEqual(["m1", "m2", "m3"]);
  });

  it("offers a stored promise to the person it was made to as one they may release", () => {
    const later = [
      message({ id: "m9", authorId: ANA, text: "don't bother, found it", minute: 30 }),
    ];
    const targets = promiseTargets({
      acted: actOverDm(later, PAIR),
      cursor: Option.none(),
      changeGate: "cue",
      open: [openPromise(), openPromise({ alias: "P2", counterpartIds: ["mem_lee"] })],
      conversationOf: {},
    });

    expect(targetIds(targets)).toStrictEqual(["m9"]);
    expect(targets[0]?.canChange).toStrictEqual([]);
    expect(targets[0]?.canRelease).toStrictEqual(["P1"]);
  });

  it("never offers a promise to the line it already sits on, or to an earlier one", () => {
    const sameLine = [
      message({ id: "m9", authorId: KAI, text: "actually Monday instead", minute: 30 }),
    ];
    const saidAt = new Date(Date.UTC(2026, 9, 12, 9, 30)).toISOString();

    expect(
      promiseTargets({
        acted: actOverDm(sameLine, PAIR),
        cursor: Option.none(),
        changeGate: "cue",
        open: [openPromise({ saidAt })],
        conversationOf: {},
      }),
    ).toStrictEqual([]);
  });

  it("keeps a circle chat promise to lines in the same conversation", () => {
    const lines = [
      message({ id: "m9", authorId: KAI, text: "actually Monday instead", minute: 30 }),
      message({ id: "m10", authorId: KAI, text: "forget it, can't make it", minute: 31 }),
    ];
    const targets = promiseTargets({
      acted: actOverDm(lines, PAIR),
      cursor: Option.none(),
      changeGate: "cue",
      open: [openPromise({ conversationId: "post-1" })],
      conversationOf: { m9: "post-1", m10: "post-2" },
    });

    expect(Array.map(targets, ({ canChange }) => canChange)).toStrictEqual([["P1"], []]);
  });
});

describe("the change gate", () => {
  const quiet = [
    message({ id: "m9", authorId: KAI, text: "it'll be with you Monday now", minute: 30 }),
    message({
      id: "m10",
      authorId: ANA,
      text: "I found the contract in the shared drive",
      minute: 31,
    }),
    message({ id: "m11", authorId: "mem_lee", text: "morning all", minute: 32 }),
  ];
  const scope = {
    acted: actOverDm(quiet, PAIR),
    cursor: Option.none(),
    open: [openPromise()],
    conversationOf: {},
  };

  it("leaves a line with no cue out while the gate is on cues", () => {
    expect(promiseTargets({ ...scope, changeGate: "cue" })).toStrictEqual([]);
  });

  it("sends every later line by the owner or the person it was made to once the gate is open", () => {
    const targets = promiseTargets({ ...scope, changeGate: "open" });

    expect(targetIds(targets)).toStrictEqual(["m9", "m10"]);
    expect(Array.map(targets, ({ canChange }) => canChange)).toStrictEqual([["P1"], []]);
    expect(Array.map(targets, ({ canRelease }) => canRelease)).toStrictEqual([[], ["P1"]]);
  });

  it("opens nothing for someone with no stored promise to change or release", () => {
    expect(promiseTargets({ ...scope, open: [], changeGate: "open" })).toStrictEqual([]);
  });

  const busy = [
    message({ id: "c1", authorId: KAI, text: "I'll send the budget sheet tomorrow", minute: 20 }),
    ...Array.makeBy(10, (index) =>
      message({ id: `q${index}`, authorId: KAI, text: "still in meetings", minute: 30 + index }),
    ),
    message({
      id: "c2",
      authorId: KAI,
      text: "actually I can't do Friday, Monday instead",
      minute: 50,
    }),
  ];
  const crowded = { ...scope, acted: actOverDm(busy, PAIR) };

  it("never lets gate-only lines push a commitment or a cue line out of the eight", () => {
    const targets = targetIds(promiseTargets({ ...crowded, changeGate: "open" }));

    expect(targets).toStrictEqual(["c1", "q4", "q5", "q6", "q7", "q8", "q9", "c2"]);
    expect(targetIds(promiseTargets({ ...crowded, changeGate: "cue" }))).toStrictEqual([
      "c1",
      "c2",
    ]);
  });

  it("puts commitment and cue lines in the first chunk, each chunk in the order it was said", () => {
    const chunks = Array.map(promiseChunks({ ...crowded, changeGate: "open" }), targetIds);

    expect(chunks).toStrictEqual([
      ["c1", "q0", "q1", "q2", "q3", "q4", "q5", "c2"],
      ["q6", "q7", "q8", "q9"],
    ]);
    expect(Array.map(promiseChunks({ ...crowded, changeGate: "cue" }), targetIds)).toStrictEqual([
      ["c1", "c2"],
    ]);
  });
});

describe("scopedPromiseTargets", () => {
  it("sends only the open promises a target may change, newest first, at most twelve", () => {
    const open = Array.makeBy(14, (index) =>
      openPromise({
        alias: `P${index + 1}`,
        saidAt: new Date(Date.UTC(2026, 9, 11, 9, index)).toISOString(),
      }),
    );
    const scope = {
      open: [...open, openPromise({ alias: "P15", ownerId: ANA })],
      conversationOf: {},
    };
    const targets = promiseTargets({
      acted: actOverDm(
        [message({ id: "m9", authorId: KAI, text: "actually Monday instead", minute: 30 })],
        PAIR,
      ),
      cursor: Option.none(),
      changeGate: "cue",
      ...scope,
    });
    const scoped = scopedPromiseTargets({ targets, ...scope });

    expect(Array.map(scoped.openPromises, ({ alias }) => alias)).toStrictEqual([
      "P14",
      "P13",
      "P12",
      "P11",
      "P10",
      "P9",
      "P8",
      "P7",
      "P6",
      "P5",
      "P4",
      "P3",
    ]);
    expect(scoped.targets[0]?.canChange).toStrictEqual([
      "P3",
      "P4",
      "P5",
      "P6",
      "P7",
      "P8",
      "P9",
      "P10",
      "P11",
      "P12",
      "P13",
      "P14",
    ]);
    expect(scoped.openPromises[0]).not.toHaveProperty("conversationId");
  });
});

describe("dmSettledPrompt", () => {
  it("frames the check as a two-person conversation and lists the messages", () => {
    const prompt = dmSettledPrompt({
      messages: [message({ id: "m1", authorId: ANA, text: "Let's ship Tuesday", minute: 0 })],
      people: { [ANA]: "Ana", [KAI]: "Kai" },
    });

    expect(prompt).toContain("a direct conversation between two people");
    expect(prompt).toContain("A person agreeing with their own proposal never counts.");
    expect(prompt).toContain("[m1] Ana (mem_ana): Let's ship Tuesday");
  });
});
