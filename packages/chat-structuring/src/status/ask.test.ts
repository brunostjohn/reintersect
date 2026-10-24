import type { ChatMessage, SettledProposal } from "#contract/index";
import type { AgreementStateOptions, RecordedAgreement } from "./standing.ts";
import type { SettledAsk, SettledAskMark, TimedReaction } from "./types.ts";
import { Array, Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import { actOver } from "./acted.ts";
import { agreedCandidates } from "./agreed.ts";
import {
  deferredSignalAskAtMs,
  heardThroughMs,
  SETTLED_SIGNAL_COOLDOWN,
  settledAsk,
} from "./ask.ts";
import { agreementSignals } from "./signals.ts";
import { anchoredAgreement, settledCandidate } from "./standing.ts";

const START = Date.parse("2026-10-05T09:00:00.000Z");

const at = (minutes: number) => START + minutes * 60_000;

const LATER = at(30);

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(at(Number(id.slice(1)))).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const thumb = (messageId: string, actorId: string, minutes: number): TimedReaction => ({
  messageId,
  emoji: "\u{1F44D}",
  actorId,
  atMs: at(minutes),
});

const reactedWith = (message: ChatMessage, reactions: ReadonlyArray<TimedReaction>) => ({
  ...message,
  reactions: Array.map(
    Array.filter(reactions, ({ messageId }) => messageId === message.id),
    ({ emoji, actorId }) => ({ emoji, actorIds: [actorId] }),
  ),
});

const PLAN = say("m1", "kai", "final plan: launch Tuesday at noon, HN at 6am");

const named = (overrides: Partial<SettledProposal> = {}): SettledProposal => ({
  proposalId: "m1",
  kind: "plan",
  commits: true,
  acceptanceIds: [],
  objectionIds: [],
  statement: "Go ahead",
  ...overrides,
});

const discussing: RecordedAgreement = {
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAtMs: at(0),
  agreedMessageId: null,
  agreedAtMs: null,
};

interface AskOverOptions {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly reactions?: ReadonlyArray<TimedReaction>;
  readonly state?: RecordedAgreement;
  readonly lastAsk?: SettledAskMark;
  readonly nowMs?: number;
}

const stateOver = ({
  messages,
  reactions = [],
  state = discussing,
}: AskOverOptions): AgreementStateOptions => ({
  acted: actOver(Array.map(messages, (message) => reactedWith(message, reactions))),
  state,
  cleared: Option.none(),
});

const askOptions = ({ nowMs = LATER, ...options }: AskOverOptions) => ({
  ...stateOver(options),
  reactions: options.reactions ?? [],
  lastAsk: Option.fromNullable(options.lastAsk),
  nowMs,
});

const askOver = (options: AskOverOptions) => settledAsk(askOptions(options));

const deferredOver = (options: AskOverOptions) => deferredSignalAskAtMs(askOptions(options));

const triggerOf = (ask: Option.Option<SettledAsk>) => Option.map(ask, ({ trigger }) => trigger);

const signalActorsOf = (ask: Option.Option<SettledAsk>) =>
  Option.map(ask, (asked) =>
    asked.trigger === "signal" ? Array.map(asked.signals, ({ actorId }) => actorId) : [],
  );

const signalTargets = (options: AskOverOptions) =>
  Array.map(
    agreementSignals({
      acted: stateOver(options).acted,
      reactions: options.reactions ?? [],
    }),
    ({ kind, targetId }) => `${kind}:${targetId}`,
  );

describe("agreement signals", () => {
  it("reads agreement words, agreeing reactions and short affirmative replies to someone else", () => {
    expect(
      signalTargets({
        messages: [
          PLAN,
          say("m2", "ada", "ok", { replyToId: "m1" }),
          say("m3", "theo", "+1"),
          say("m4", "juno", "the HN post is drafted"),
          say("m5", "kai", "great"),
        ],
        reactions: [thumb("m4", "noor", 6), thumb("m1", "kai", 6)],
      }),
    ).toEqual(["affirmative:m1", "agreement:m2", "affirmative:m4", "reaction:m4"]);
  });

  it("ignores a question, a long hedge, a laugh and the author agreeing with themselves", () => {
    expect(
      signalTargets({
        messages: [
          PLAN,
          say("m2", "ada", "ok?"),
          say("m3", "theo", "ok but only after the freeze lifts"),
          say("m4", "kai", "yes, and I'll post the HN link", { replyToId: "m1" }),
        ],
        reactions: [{ ...thumb("m1", "ada", 5), emoji: "\u{1F602}" }],
      }),
    ).toEqual([]);
  });
});

describe("agreement signals from the person a question or request was put to", () => {
  const shipTonight = say("m1", "ada", "@Kai can we ship the reactions migration tonight?", {
    mentions: ["kai"],
  });

  it("leaves out a bare yes, which answers the ask instead of agreeing on a proposal", () => {
    const options = {
      messages: [
        shipTonight,
        say("m2", "kai", "yep"),
        say("m3", "kai", "@Ada want me to post in ops before I run it?", { mentions: ["ada"] }),
        say("m4", "ada", "yes please"),
        say("m5", "theo", "@Juno can you take the release notes?", { mentions: ["juno"] }),
        say("m6", "juno", "on it"),
      ],
    };

    expect(signalTargets(options)).toEqual([]);
    expect(askOver(options)).toEqual(Option.none());
  });

  it("still reads agreement words and reactions from them, and a yes from anyone else", () => {
    expect(
      signalTargets({
        messages: [
          shipTonight,
          say("m2", "kai", "yep, sounds good"),
          say("m3", "theo", "@Juno can you take the release notes?", { mentions: ["juno"] }),
          say("m4", "noor", "yep"),
        ],
        reactions: [thumb("m3", "juno", 5)],
      }),
    ).toEqual(["agreement:m1", "agreement:m3", "reaction:m3"]);
  });
});

describe("the settled task is asked on a signal", () => {
  const reaction = thumb("m1", "ada", 3);

  it("asks about a thumbs-up on a plan the rules never tag, and anchors on that plan", () => {
    const messages: Array.NonEmptyReadonlyArray<ChatMessage> = [
      reactedWith(PLAN, [reaction]),
      say("m2", "juno", "morning all"),
    ];
    const options = { messages, reactions: [reaction] };
    const ask = askOver(options);

    expect(settledCandidate(stateOver(options))).toEqual(Option.none());
    expect(agreedCandidates(stateOver(options).acted)).toEqual([]);
    expect(triggerOf(ask)).toEqual(Option.some("signal"));
    expect(
      Option.map(
        anchoredAgreement({
          ...stateOver(options),
          output: { proposals: [named({ statement: "Launch Tuesday at noon" })] },
        }),
        ({ candidate }) => candidate,
      ),
    ).toEqual(
      Option.some({
        proposalId: "m1",
        proposerId: "kai",
        implied: false,
        supporters: ["ada"],
        evidenceMessageIds: ["m1"],
        reactionSupporters: ["ada"],
        disputed: false,
      }),
    );
  });

  it("keeps asking about a rules candidate first", () => {
    expect(
      triggerOf(
        askOver({
          messages: [say("m1", "kai", "let's ship on Friday"), say("m2", "ada", "sounds good")],
        }),
      ),
    ).toEqual(Option.some("candidate"));
  });

  it("still asks about a rules candidate inside the cooldown", () => {
    const options = {
      messages: [say("m1", "kai", "let's ship on Friday"), say("m2", "ada", "sounds good")],
      lastAsk: { atMs: at(1.5), heardThroughMs: at(1) },
      nowMs: at(2.5),
    };

    expect(triggerOf(askOver(options))).toEqual(Option.some("candidate"));
    expect(deferredOver(options)).toEqual(Option.none());
  });

  it("doesn't ask about a rules candidate again when nothing arrived since the last ask", () => {
    const messages = [say("m1", "kai", "let's ship on Friday"), say("m2", "ada", "sounds good")];
    const heard = { messages, lastAsk: { atMs: at(2.5), heardThroughMs: at(2) } };

    expect(askOver(heard)).toEqual(Option.none());
    expect(
      triggerOf(askOver({ ...heard, messages: [...messages, say("m3", "theo", "+1 from me")] })),
    ).toEqual(Option.some("candidate"));
  });
});

describe("the signal cooldown delays an ask, never drops it", () => {
  const reaction = thumb("m1", "ada", 3);
  const burst = [reaction, thumb("m1", "theo", 3.5), thumb("m1", "juno", 4)];
  const firstAsk: SettledAskMark = {
    atMs: at(3.2),
    heardThroughMs: heardThroughMs([PLAN], [reaction]),
  };
  const cooldownEnds = at(3.2) + Duration.toMillis(SETTLED_SIGNAL_COOLDOWN);

  it("defers the rest of a burst inside the cooldown and asks it with the same last ask after", () => {
    const inCooldown = { messages: [PLAN], reactions: burst, lastAsk: firstAsk, nowMs: at(4.5) };
    const afterCooldown = { ...inCooldown, nowMs: cooldownEnds };

    expect(triggerOf(askOver({ messages: [PLAN], reactions: [reaction], nowMs: at(3.2) }))).toEqual(
      Option.some("signal"),
    );
    expect(askOver(inCooldown)).toEqual(Option.none());
    expect(deferredOver(inCooldown)).toEqual(Option.some(cooldownEnds));
    expect(askOver({ ...inCooldown, nowMs: cooldownEnds - 1 })).toEqual(Option.none());
    expect(signalActorsOf(askOver(afterCooldown))).toEqual(Option.some(["theo", "juno"]));
    expect(deferredOver(afterCooldown)).toEqual(Option.none());
  });

  it("never asks again about a signal at or before the last ask's heard-through mark", () => {
    const heard = {
      messages: [PLAN],
      reactions: burst,
      lastAsk: { atMs: at(4), heardThroughMs: at(4) },
    };
    const newer = { ...heard, reactions: [...burst, thumb("m1", "noor", 4.5)] };

    expect(askOver({ ...heard, nowMs: at(4.5) })).toEqual(Option.none());
    expect(deferredOver({ ...heard, nowMs: at(4.5) })).toEqual(Option.none());
    expect(askOver({ ...heard, nowMs: LATER })).toEqual(Option.none());
    expect(deferredOver({ ...newer, nowMs: at(4.5) })).toEqual(Option.some(at(9)));
    expect(signalActorsOf(askOver({ ...newer, nowMs: LATER }))).toEqual(Option.some(["noor"]));
  });

  it("asks about a thumbs-up on another plan at 10:02, after an ask at 10:00, once 10:05 comes", () => {
    const planA = say("m55", "kai", "final plan: launch Tuesday at noon, HN at 6am");
    const planB = say("m61", "juno", "docs plan: freeze them Monday, publish them with the launch");
    const reactions = [thumb("m55", "ada", 59), thumb("m61", "theo", 62)];
    const options = {
      messages: [planA, planB],
      reactions,
      lastAsk: { atMs: at(60), heardThroughMs: at(59) },
    };
    const tenOhFive = at(60) + Duration.toMillis(SETTLED_SIGNAL_COOLDOWN);
    const targetsAt = (nowMs: number) =>
      Option.map(askOver({ ...options, nowMs }), (ask) =>
        ask.trigger === "signal" ? Array.map(ask.signals, ({ targetId }) => targetId) : [],
      );

    expect(settledCandidate(stateOver(options))).toEqual(Option.none());
    expect(targetsAt(at(62.25))).toEqual(Option.none());
    expect(deferredOver({ ...options, nowMs: at(62.25) })).toEqual(Option.some(tenOhFive));
    expect(targetsAt(tenOhFive)).toEqual(Option.some(["m61"]));
    expect(targetsAt(tenOhFive + 15_000)).toEqual(Option.some(["m61"]));
  });
});

describe("a signal never asks where the answer couldn't move the card", () => {
  const AGREED = [
    say("m1", "kai", "let's ship on Friday"),
    say("m2", "theo", "sounds good"),
    say("m3", "ada", "works for me"),
    say("m4", "noor", "the launch checklist is in the drive"),
    say("m5", "kai", "ok", { replyToId: "m4" }),
  ];
  const agreedOnFriday: RecordedAgreement = {
    phase: "agreed",
    phaseSource: "machine",
    phaseChangedAtMs: at(3.5),
    agreedMessageId: "m1",
    agreedAtMs: at(3.5),
  };

  it("never displaces a standing agreement with an implied one", () => {
    const later = { messages: AGREED, reactions: [thumb("m4", "theo", 6)] };

    expect(askOver({ ...later, state: agreedOnFriday })).toEqual(Option.none());
    expect(askOver({ ...later, state: { ...agreedOnFriday, phase: "waiting" } })).toEqual(
      Option.none(),
    );
  });

  it("never asks in a machine-held phase or about a signal older than a person's status", () => {
    const options = { messages: [PLAN], reactions: [thumb("m1", "ada", 3)] };

    expect(
      askOver({ ...options, state: { ...discussing, phase: "done", phaseChangedAtMs: at(2) } }),
    ).toEqual(Option.none());
    expect(
      askOver({
        ...options,
        state: { ...discussing, phaseSource: "person", phaseChangedAtMs: at(4) },
      }),
    ).toEqual(Option.none());
    expect(
      triggerOf(
        askOver({
          ...options,
          state: { ...discussing, phaseSource: "person", phaseChangedAtMs: at(2) },
        }),
      ),
    ).toEqual(Option.some("signal"));
  });

  it("never asks again about a message from before the last agreement", () => {
    expect(
      askOver({
        messages: [PLAN],
        reactions: [thumb("m1", "ada", 6)],
        state: { ...discussing, agreedAtMs: at(5) },
      }),
    ).toEqual(Option.none());
  });
});

describe("a signal answer anchors on the proposal it names", () => {
  const anchorOf = (
    messages: Array.NonEmptyReadonlyArray<ChatMessage>,
    proposal: Partial<SettledProposal>,
  ) =>
    Option.map(
      anchoredAgreement({ ...stateOver({ messages }), output: { proposals: [named(proposal)] } }),
      ({ candidate }) => ({
        proposalId: candidate.proposalId,
        backing: candidate.evidenceMessageIds,
      }),
    );

  it("anchors on the named proposal, with the named acceptances as its backing", () => {
    const messages: Array.NonEmptyReadonlyArray<ChatMessage> = [
      PLAN,
      say("m2", "ada", "ok", { replyToId: "m1" }),
    ];

    expect(anchorOf(messages, { acceptanceIds: ["m2"] })).toEqual(
      Option.some({ proposalId: "m1", backing: ["m1", "m2"] }),
    );
  });

  it("anchors nothing when the answer names an objection to the plan, or only the proposer accepts", () => {
    const disputed: Array.NonEmptyReadonlyArray<ChatMessage> = [
      PLAN,
      say("m2", "ada", "ok", { replyToId: "m1" }),
      say("m3", "theo", "I don't think noon works for the EU folks"),
    ];

    expect(anchorOf(disputed, { acceptanceIds: ["m2"], objectionIds: ["m3"] })).toEqual(
      Option.none(),
    );
    expect(anchorOf([PLAN, say("m2", "kai", "ok")], { acceptanceIds: ["m2"] })).toEqual(
      Option.none(),
    );
  });

  it("keeps the plan when later talk the answer doesn't name as an objection disagrees", () => {
    const messages: Array.NonEmptyReadonlyArray<ChatMessage> = [
      PLAN,
      say("m2", "ada", "ok", { replyToId: "m1" }),
      say("m3", "theo", "no idea why the old launch page is still up"),
    ];

    expect(anchorOf(messages, { acceptanceIds: ["m2"] })).toEqual(
      Option.some({ proposalId: "m1", backing: ["m1", "m2"] }),
    );
  });
});
