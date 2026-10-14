import type { ChatMessage, StatusOutput } from "@reintersect/chat-structuring/contract";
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
          Array.append(messages, say(8, "ada", "I don't think Friday works anymore")),
          agreedState("m1"),
        ),
      ).change,
    ).toEqual(Option.some("agreed -> discussing"));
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
    const { agreement, verdict } = settledVerdict({
      ...agreementState,
      messages,
      settled: Option.map(ask, (asked) => ({
        ask: asked,
        output: Option.some({
          agreed: true,
          statement: "Launch Tuesday at noon",
          evidenceMessageIds: ["m1"],
          confidence: 0.9,
        }),
      })),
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
    const { agreement, verdict } = settledVerdict({
      ...agreementState,
      messages,
      settled: Option.map(ask, (asked) => ({
        ask: asked,
        output: Option.some({
          agreed: true,
          statement: "The welcome email ships without the Slack import paragraph",
          evidenceMessageIds: ["m1", "m2"],
          confidence: 0.9,
        }),
      })),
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
});
