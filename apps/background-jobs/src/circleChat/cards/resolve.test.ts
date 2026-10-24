import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
} from "@reintersect/chat-structuring/contract";
import type { CardState, ResolvableCard } from "#circleChat/cards/types";
import { describe, expect, it } from "@effect/vitest";
import {
  actOver,
  DEFAULT_STATUS_SET,
  deriveWaitingOn,
  settledAsk,
} from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { settledVerdict } from "#circleChat/cards/inference";
import { resolveCardStatus } from "#circleChat/cards/resolve";
import { BASE_MS, chatMessage, minutesAfter } from "#circleChat/testFixtures";

const say = (minute: number, authorId: string, text: string, extra: Partial<ChatMessage> = {}) =>
  chatMessage({ id: `m${minute}`, authorId, text, createdAt: minutesAfter(minute), ...extra });

const AGREED: Array.NonEmptyReadonlyArray<ChatMessage> = [
  say(1, "maya", "let's ship on Friday"),
  say(2, "kai", "sounds good"),
  say(3, "ada", "works for me"),
];

const MICRO_AGREEMENT = [
  say(4, "theo", "x1 unrelated note here"),
  say(5, "juno", "another unrelated note here"),
  say(6, "maya", "the release notes draft is in the doc now"),
  say(7, "kai", "nice, i like it"),
];

const AGREED_AT_MS = BASE_MS + 3.5 * 60_000;

const agreedState = (agreedMessageId: string | null): CardState => ({
  titleText: "Friday launch",
  titleSource: "machine",
  phase: "agreed",
  phaseSource: "machine",
  phaseChangedAtMs: AGREED_AT_MS,
  circleStatusId: null,
  revision: 3,
  agreedMessageId,
  agreedAtMs: AGREED_AT_MS,
  lastMessageAtMs: BASE_MS + 7 * 60_000,
  createdAtMs: BASE_MS,
  decided: false,
  waitingOn: [],
  waitingOnRoom: false,
});

const contextFor = (
  messages: Array.NonEmptyReadonlyArray<ChatMessage>,
  state: CardState,
): ResolvableCard => {
  const acted = actOver(messages);

  return {
    state,
    asks: { ...deriveWaitingOn(acted), acted },
    messages,
    reactions: [],
    statusSet: DEFAULT_STATUS_SET,
    heardSinceMs: state.phaseChangedAtMs,
    agreementCleared: Option.none(),
  };
};

const STATUS_SAYS_AGREED = Option.some<StatusOutput>({
  statusId: "agreed",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: ["m1", "m2", "m3"],
  confidence: 0.9,
});

const changeAfter = (context: ResolvableCard) => {
  const ask = settledAsk({
    acted: context.asks.acted,
    state: context.state,
    cleared: context.agreementCleared,
    reactions: [],
    lastAsk: Option.none(),
    nowMs: BASE_MS + 9 * 60_000,
  });

  return {
    asksSettled: Option.isSome(ask),
    change: Option.map(
      resolveCardStatus({
        context,
        status: STATUS_SAYS_AGREED,
        agreement: Option.none(),
        verdict: Option.none(),
        nowMs: BASE_MS + 9 * 60_000,
      }).change,
      ({ from, to }) => `${from} -> ${to}`,
    ),
  };
};

describe("a micro-agreement after Agreed, resolved the way a card refresh resolves it", () => {
  const messages = Array.appendAll(AGREED, MICRO_AGREEMENT);

  it("keeps a chat agreement Agreed without asking the settled task", () => {
    expect(changeAfter(contextFor(messages, agreedState("m1")))).toEqual({
      asksSettled: false,
      change: Option.none(),
    });
  });

  it("keeps a call's agreement Agreed without asking the settled task", () => {
    expect(changeAfter(contextFor(messages, agreedState(null)))).toEqual({
      asksSettled: false,
      change: Option.none(),
    });
  });

  it("still reopens a chat agreement when someone pushes back on it", () => {
    expect(
      changeAfter(
        contextFor(
          Array.append(
            messages,
            say(8, "ada", "I don't think Friday works anymore", { replyToId: "m1" }),
          ),
          agreedState("m1"),
        ),
      ).change,
    ).toEqual(Option.some("agreed -> discussing"));
  });

  it("keeps a chat agreement through pushback on something else", () => {
    expect(
      changeAfter(
        contextFor(
          Array.append(messages, say(8, "ada", "I don't think the draft link works")),
          agreedState("m1"),
        ),
      ).change,
    ).toEqual(Option.none());
  });
});

describe("done and doing from the status task", () => {
  const FIXED = Array.appendAll(AGREED, [
    say(5, "rafe", "the export fix is live now"),
    say(6, "kai", "nice"),
  ]);

  const answered = (statusId: string, evidenceMessageIds: ReadonlyArray<string>) =>
    Option.some<StatusOutput>({
      statusId,
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds,
      confidence: 0.9,
    });

  const doing: CardState = {
    ...agreedState(null),
    phase: "doing",
    agreedAtMs: null,
    phaseChangedAtMs: BASE_MS + 4 * 60_000,
  };

  const resolvedFrom = (
    state: CardState,
    status: Option.Option<StatusOutput>,
    saidInChat = false,
  ) =>
    resolveCardStatus({
      context: contextFor(FIXED, state),
      status,
      agreement: Option.none(),
      verdict: Option.none(),
      nowMs: BASE_MS + 9 * 60_000,
      saidInChat,
    });

  const moved = (resolved: ReturnType<typeof resolveCardStatus>) =>
    Option.map(resolved.change, ({ from, to }) => `${from} -> ${to}`);

  it("moves an Agreed conversation to Done over its held agreement", () => {
    const resolved = resolvedFrom(agreedState("m1"), answered("done", ["m5", "m6"]));

    expect(moved(resolved)).toEqual(Option.some("agreed -> done"));
    expect(resolved.evidenceMessageIds).toEqual(["m5", "m6"]);
    expect(Option.map(resolved.inferred, ({ inferredBy }) => inferredBy)).toEqual(
      Option.some("status"),
    );
    expect(resolved.recorded).toEqual(Option.none());
  });

  it("takes a Doing said in chat to Done, never a Doing that work holds", () => {
    expect(moved(resolvedFrom(doing, answered("done", ["m5", "m6"]), true))).toEqual(
      Option.some("doing -> done"),
    );
    expect(moved(resolvedFrom(doing, answered("done", ["m5", "m6"])))).toEqual(Option.none());
    expect(moved(resolvedFrom(doing, answered("discussing", []), true))).toEqual(Option.none());
  });
});

describe("a thumbs-up-only agreement on a plan the rules never tag", () => {
  it("moves the card to Agreed on the plan, though the thumbs-up lands after it", () => {
    const thumbAtMs = BASE_MS + 2 * 60_000;
    const messages: Array.NonEmptyReadonlyArray<ChatMessage> = [
      say(1, "maya", "final plan: launch Tuesday at noon, HN at 6am", {
        reactions: [{ emoji: "\u{1F44D}", actorIds: ["kai"] }],
      }),
    ];
    const state: CardState = {
      ...agreedState(null),
      phase: "discussing",
      phaseChangedAtMs: BASE_MS,
      agreedAtMs: null,
    };
    const context: ResolvableCard = {
      ...contextFor(messages, state),
      reactions: [{ _tag: "Reaction", atMs: thumbAtMs, actorId: "kai" }],
    };
    const agreementState = {
      acted: context.asks.acted,
      state,
      cleared: Option.none(),
    };
    const ask = settledAsk({
      ...agreementState,
      reactions: [{ messageId: "m1", emoji: "\u{1F44D}", actorId: "kai", atMs: thumbAtMs }],
      lastAsk: Option.none(),
      nowMs: BASE_MS + 9 * 60_000,
    });
    const answer: SettledOutput = {
      proposals: [
        {
          proposalId: "m1",
          kind: "plan",
          commits: true,
          acceptanceIds: [],
          objectionIds: [],
          statement: "Launch Tuesday at noon",
        },
      ],
    };
    const { agreement, verdict } = settledVerdict({
      ...agreementState,
      output: Option.as(ask, answer),
    });
    const resolved = resolveCardStatus({
      context,
      status: Option.some<StatusOutput>({
        statusId: "discussing",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 0.7,
      }),
      agreement,
      verdict,
      nowMs: BASE_MS + 3 * 60_000,
    });

    expect(Option.map(ask, ({ trigger }) => trigger)).toEqual(Option.some("signal"));
    expect(Option.map(resolved.change, ({ from, to }) => `${from} -> ${to}`)).toEqual(
      Option.some("discussing -> agreed"),
    );
    expect(Option.map(resolved.recorded, ({ candidate }) => candidate.proposalId)).toEqual(
      Option.some("m1"),
    );
  });
});

describe("a question to someone in an Agreed conversation that the rules don't tag", () => {
  const deadline = say(8, "ada", "notes are 9/15 done. @Juno what's the date marketing gave", {
    mentions: ["juno"],
  });
  const waitingOnJuno = Option.some<StatusOutput>({
    statusId: "waiting",
    waitingOn: ["juno"],
    waitingOnRoom: false,
    evidenceMessageIds: ["m8"],
    confidence: 0.9,
  });
  const resolvedWith = (context: ResolvableCard, status: Option.Option<StatusOutput>) =>
    resolveCardStatus({
      context,
      status,
      agreement: Option.none(),
      verdict: Option.none(),
      nowMs: BASE_MS + 9 * 60_000,
    });

  it("waits on Juno while the agreement stands, then goes back to Agreed once she answers", () => {
    const asked = Array.append(AGREED, deadline);

    expect(contextFor(asked, agreedState("m1")).asks.waitingOn).toEqual([]);
    expect(
      Option.map(
        resolvedWith(contextFor(asked, agreedState("m1")), waitingOnJuno).change,
        ({ from, to, waitingOn }) => `${from} -> ${to} [${waitingOn}]`,
      ),
    ).toEqual(Option.some("agreed -> waiting [juno]"));

    const waiting: CardState = {
      ...agreedState("m1"),
      phase: "waiting",
      phaseChangedAtMs: BASE_MS + 8.5 * 60_000,
      waitingOn: ["juno"],
    };
    const answered = Array.append(
      asked,
      say(9, "juno", "they haven't sent one, mid november probably", { replyToId: "m8" }),
    );

    expect(
      Option.map(
        resolvedWith(contextFor(answered, waiting), waitingOnJuno).change,
        ({ from, to }) => `${from} -> ${to}`,
      ),
    ).toEqual(Option.some("waiting -> agreed"));
  });

  it("waits on Ada, and records the agreement, when it lands in the same refresh", () => {
    const messages: Array.NonEmptyReadonlyArray<ChatMessage> = [
      say(1, "theo", "let's cut the Slack import paragraph from the welcome email"),
      say(2, "mira", "sounds good, cut it"),
      say(4, "mira", "@Ada one last look? then I'll schedule it", { mentions: ["ada"] }),
    ];
    const state: CardState = {
      ...agreedState(null),
      phase: "discussing",
      phaseChangedAtMs: BASE_MS,
      agreedAtMs: null,
    };
    const context = contextFor(messages, state);
    const agreementState = { acted: context.asks.acted, state, cleared: Option.none() };
    const ask = settledAsk({
      ...agreementState,
      reactions: [],
      lastAsk: Option.none(),
      nowMs: BASE_MS + 5 * 60_000,
    });
    const answer: SettledOutput = {
      proposals: [
        {
          proposalId: "m1",
          kind: "plan",
          commits: true,
          acceptanceIds: ["m2"],
          objectionIds: [],
          statement: "The welcome email ships without the Slack import paragraph",
        },
      ],
    };
    const { agreement, verdict } = settledVerdict({
      ...agreementState,
      output: Option.as(ask, answer),
    });
    const resolved = resolveCardStatus({
      context,
      status: Option.some<StatusOutput>({
        statusId: "waiting",
        waitingOn: ["ada"],
        waitingOnRoom: false,
        evidenceMessageIds: ["m4"],
        confidence: 0.9,
      }),
      agreement,
      verdict,
      nowMs: BASE_MS + 5 * 60_000,
    });

    expect(context.asks.waitingOn).toEqual([]);
    expect(Option.map(ask, ({ trigger }) => trigger)).toEqual(Option.some("candidate"));
    expect(
      Option.map(resolved.change, ({ from, to, waitingOn }) => `${from} -> ${to} [${waitingOn}]`),
    ).toEqual(Option.some("discussing -> waiting [ada]"));
    expect(Option.map(resolved.recorded, ({ candidate }) => candidate.proposalId)).toEqual(
      Option.some("m1"),
    );
  });
});

describe("a question to the room", () => {
  const discussing: CardState = {
    ...agreedState(null),
    phase: "discussing",
    phaseChangedAtMs: BASE_MS,
    agreedAtMs: null,
  };
  const waitingForAnswer: CardState = {
    ...discussing,
    phase: "waiting",
    phaseChangedAtMs: BASE_MS + 1.5 * 60_000,
    waitingOnRoom: true,
  };
  const roomAsk = say(1, "bruno", "anyone know how to fix this?");
  const statusSaysDiscussing = Option.some<StatusOutput>({
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.7,
  });
  const resolvedWith = (
    messages: Array.NonEmptyReadonlyArray<ChatMessage>,
    state: CardState,
    status: Option.Option<StatusOutput> = Option.none(),
  ) =>
    resolveCardStatus({
      context: contextFor(messages, state),
      status,
      agreement: Option.none(),
      verdict: Option.none(),
      nowMs: BASE_MS + 9 * 60_000,
    });

  it("waits for an answer with no person named and cites the question", () => {
    const resolved = resolvedWith([roomAsk], discussing, statusSaysDiscussing);

    expect(Option.map(resolved.change, ({ to, waitingOn }) => [to, waitingOn])).toEqual(
      Option.some(["waiting", []]),
    );
    expect(Option.map(resolved.whyMessage, ({ id }) => id)).toEqual(Option.some("m1"));
  });

  it("waits on the person a follow-up ping names instead of the room", () => {
    const pinged = say(2, "bruno", "@Austin Powers", { mentions: ["austin"] });
    const resolved = resolvedWith([roomAsk, pinged], discussing, statusSaysDiscussing);

    expect(Option.map(resolved.change, ({ to, waitingOn }) => [to, waitingOn])).toEqual(
      Option.some(["waiting", ["austin"]]),
    );
    expect(resolved.evidenceMessageIds).toEqual(["m1", "m2"]);
    expect(Option.map(resolved.whyMessage, ({ id }) => id)).toEqual(Option.some("m1"));
  });

  it("clears when someone else reacts and the status task has no answer, though an older ask asked nothing", () => {
    const invitation = say(
      1,
      "ada",
      "anyone can join the settings review at 4, it's in the big room",
    );
    const linkAsk = say(2, "mira", "does anyone have the latest figma link?", {
      reactions: [{ emoji: "\u{1F440}", actorIds: ["juno"] }],
    });
    const waitingOnLink: CardState = {
      ...discussing,
      phase: "waiting",
      phaseChangedAtMs: BASE_MS + 2 * 60_000,
      waitingOnRoom: true,
    };
    const resolved = resolveCardStatus({
      context: {
        ...contextFor([invitation, linkAsk], waitingOnLink),
        reactions: [{ _tag: "Reaction", atMs: BASE_MS + 3 * 60_000, actorId: "juno" }],
      },
      status: Option.none(),
      agreement: Option.none(),
      verdict: Option.none(),
      nowMs: BASE_MS + 9 * 60_000,
    });

    expect(Option.map(resolved.change, ({ from, to }) => `${from} -> ${to}`)).toEqual(
      Option.some("waiting -> discussing"),
    );
  });

  it("holds while the status task has no answer, and clears once someone else answers", () => {
    expect(
      resolvedWith([roomAsk, say(2, "bruno", "the e2e job keeps timing out")], waitingForAnswer)
        .change,
    ).toEqual(Option.none());
    expect(
      Option.map(
        resolvedWith([roomAsk, say(2, "theo", "the runner is out of memory")], waitingForAnswer)
          .change,
        ({ from, to }) => `${from} -> ${to}`,
      ),
    ).toEqual(Option.some("waiting -> discussing"));
  });

  it("holds through an app post while the status task has no answer, but not through Reintersect's answer", () => {
    const appPost = say(2, "github", "PR 2121 merged into main", { authorKind: "app" });
    const agentAnswer = say(2, "reintersect", "the runner is out of memory", {
      authorKind: "agent",
    });

    expect(resolvedWith([roomAsk, appPost], waitingForAnswer).change).toEqual(Option.none());
    expect(
      Option.map(
        resolvedWith([roomAsk, agentAnswer], waitingForAnswer).change,
        ({ from, to }) => `${from} -> ${to}`,
      ),
    ).toEqual(Option.some("waiting -> discussing"));
  });
});

describe("a reply from the person a conversation waits on, when only that asked the status task", () => {
  const waitingState = (personId: string, sinceMinute: number): CardState => ({
    ...agreedState(null),
    phase: "waiting",
    agreedAtMs: null,
    phaseChangedAtMs: BASE_MS + sinceMinute * 60_000,
    waitingOn: [personId],
  });

  interface AnswerOptions {
    readonly statusId: string;
    readonly people?: ReadonlyArray<string>;
    readonly evidenceMessageIds: ReadonlyArray<string>;
  }

  const answered = ({ statusId, people = [], evidenceMessageIds }: AnswerOptions) =>
    Option.some<StatusOutput>({
      statusId,
      waitingOn: people,
      waitingOnRoom: false,
      evidenceMessageIds,
      confidence: 0.9,
    });

  interface MovedOptions {
    readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
    readonly state: CardState;
    readonly status: Option.Option<StatusOutput>;
    readonly closingReplies: Option.Option<ReadonlyArray<string>>;
  }

  const moved = ({ messages, state, status, closingReplies }: MovedOptions) =>
    Option.map(
      resolveCardStatus({
        context: contextFor(messages, state),
        status,
        agreement: Option.none(),
        verdict: Option.none(),
        nowMs: BASE_MS + 9 * 60_000,
        closingReplies,
      }).change,
      ({ from, to, waitingOn: people }) =>
        `${from} -> ${to}${people.length > 0 ? ` ${Array.join(people, ", ")}` : ""}`,
    );

  const REQUESTED: Array.NonEmptyReadonlyArray<ChatMessage> = [
    say(1, "odile", "@rafe can you add me to the testflight?", { mentions: ["rafe"] }),
    say(2, "rafe", "u r on the testflight"),
  ];

  const HANDED_BACK: Array.NonEmptyReadonlyArray<ChatMessage> = [
    say(1, "odile", "@rafe can you send the update to the partners once the view is ready?", {
      mentions: ["rafe"],
    }),
    say(2, "rafe", "which view?"),
    say(3, "odile", "the board view from the import"),
  ];

  const ANSWERED: Array.NonEmptyReadonlyArray<ChatMessage> = [
    say(1, "odile", "@rafe is the beta on the testflight yet?", { mentions: ["rafe"] }),
    say(2, "rafe", "yes it went up this morning"),
    say(3, "odile", "ty"),
  ];

  const handedBackWaiting = {
    messages: HANDED_BACK,
    state: waitingState("odile", 2.5),
    status: answered({ statusId: "waiting", people: ["rafe"], evidenceMessageIds: ["m1", "m3"] }),
  };

  const answeredDone = {
    messages: ANSWERED,
    state: waitingState("rafe", 1.5),
    status: answered({ statusId: "done", evidenceMessageIds: ["m1", "m2", "m3"] }),
  };

  it("keeps the rules' Discussing when the status task says Waiting", () => {
    expect(moved({ ...handedBackWaiting, closingReplies: Option.some(["m3"]) })).toEqual(
      Option.some("waiting -> discussing"),
    );
  });

  it("keeps the rules' Discussing when the status task says Done on an answered question", () => {
    expect(moved({ ...answeredDone, closingReplies: Option.some(["m2"]) })).toEqual(
      Option.some("waiting -> discussing"),
    );
  });

  it("takes Done when the reply did what the request that opened the conversation asked", () => {
    expect(
      moved({
        messages: REQUESTED,
        state: waitingState("rafe", 1.5),
        status: answered({ statusId: "done", evidenceMessageIds: ["m1", "m2"] }),
        closingReplies: Option.some(["m2"]),
      }),
    ).toEqual(Option.some("waiting -> done"));
  });

  it("keeps the rules' Discussing when the Done closes an older request than the reply", () => {
    const handedOn: Array.NonEmptyReadonlyArray<ChatMessage> = [
      ...REQUESTED,
      say(3, "odile", "@tove please check the build", { mentions: ["tove"] }),
      say(4, "tove", "sure"),
    ];

    expect(
      moved({
        messages: handedOn,
        state: waitingState("tove", 3.5),
        status: answered({ statusId: "done", evidenceMessageIds: ["m1", "m2"] }),
        closingReplies: Option.some(["m4"]),
      }),
    ).toEqual(Option.some("waiting -> discussing"));
  });

  it("applies every answer as before when another cue asked the status task", () => {
    expect(moved({ ...handedBackWaiting, closingReplies: Option.none() })).toEqual(
      Option.some("waiting -> waiting rafe"),
    );
    expect(moved({ ...answeredDone, closingReplies: Option.none() })).toEqual(
      Option.some("waiting -> done"),
    );
  });
});
