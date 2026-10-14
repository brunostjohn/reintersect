import type { ChatMessage, SettledOutput } from "#contract/index";
import type { AgreementStateOptions, RecordedAgreement } from "./standing.ts";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { actOver } from "./acted.ts";
import { latestAgreement } from "./agreed.ts";
import { anchoredAgreement, keptAgreementAtMs, settledCandidate } from "./standing.ts";

const START = Date.parse("2026-10-05T09:00:00.000Z");

const at = (minutes: number) => START + minutes * 60_000;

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

const AGREEMENT: Array.NonEmptyReadonlyArray<ChatMessage> = [
  say("m1", "kai", "let's ship on Friday"),
  say("m2", "theo", "sounds good"),
  say("m3", "ada", "works for me"),
];

const CHATTER = [
  say("m4", "noor", "the launch checklist is in the drive"),
  say("m5", "juno", "morning all"),
  say("m6", "kai", "the release notes draft is in the doc now"),
  say("m7", "theo", "nice, i like it"),
];

const MOVED = [
  say("m8", "theo", "let's move the launch to monday instead"),
  say("m9", "ada", "agreed, monday works", { replyToId: "m8" }),
];

const agreedOnFriday: RecordedAgreement = {
  phase: "agreed",
  phaseSource: "machine",
  phaseChangedAtMs: at(3.5),
  agreedMessageId: "m1",
  agreedAtMs: at(3.5),
};

const fromCall: RecordedAgreement = { ...agreedOnFriday, agreedMessageId: null };

const discussing: RecordedAgreement = {
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAtMs: at(0),
  agreedMessageId: null,
  agreedAtMs: null,
};

const over = (
  messages: ReadonlyArray<ChatMessage>,
  state: RecordedAgreement,
  cleared: AgreementStateOptions["cleared"] = Option.none(),
): AgreementStateOptions => ({ acted: actOver(messages), state, cleared });

const candidateOf = (options: AgreementStateOptions) =>
  Option.map(settledCandidate(options), ({ proposalId }) => proposalId);

const kept = (
  options: AgreementStateOptions,
  verdict: Option.Option<SettledOutput> = Option.none(),
) => keptAgreementAtMs({ ...options, verdict });

const NOT_AGREED = Option.some({
  agreed: false,
  statement: "",
  evidenceMessageIds: [],
  confidence: 0.9,
});

describe("a micro-agreement after a standing agreement", () => {
  const messages = [...AGREEMENT, ...CHATTER];

  it("is the latest agreement the rules see", () => {
    expect(
      Option.map(latestAgreement(actOver(messages)), ({ proposalId, implied }) => ({
        proposalId,
        implied,
      })),
    ).toEqual(Option.some({ proposalId: "m6", implied: true }));
  });

  it("never asks the settled task about it while the chat agreement stands", () => {
    expect(candidateOf(over(messages, agreedOnFriday))).toEqual(Option.none());
    expect(candidateOf(over(messages, { ...agreedOnFriday, phase: "waiting" }))).toEqual(
      Option.none(),
    );
  });

  it("keeps the chat agreement from its last backing message", () => {
    expect(kept(over(messages, agreedOnFriday))).toEqual(Option.some(at(3)));
    expect(kept(over(messages, { ...agreedOnFriday, phase: "waiting" }))).toEqual(
      Option.some(at(3)),
    );
  });

  it("never asks about it while a call's agreement stands, and keeps the call's agreement", () => {
    expect(candidateOf(over(messages, fromCall))).toEqual(Option.none());
    expect(kept(over(messages, fromCall))).toEqual(Option.some(at(3.5)));
  });

  it("asks about it when no agreement stands", () => {
    expect(candidateOf(over(messages, discussing))).toEqual(Option.some("m6"));
  });
});

describe("an explicit proposal after a standing agreement", () => {
  it("is asked about and displaces the chat agreement once someone backs it", () => {
    const options = over([...AGREEMENT, ...CHATTER, ...MOVED], agreedOnFriday);

    expect(candidateOf(options)).toEqual(Option.some("m8"));
    expect(kept(options)).toEqual(Option.none());
  });

  it("reopens the chat agreement when nobody backs it, with nothing to ask", () => {
    const options = over([...AGREEMENT, ...CHATTER, MOVED[0]], agreedOnFriday);

    expect(candidateOf(options)).toEqual(Option.none());
    expect(kept(options)).toEqual(Option.none());
  });

  it("reopens a call's agreement only when the settled task says it isn't agreed", () => {
    const options = over([...AGREEMENT, ...CHATTER, ...MOVED], fromCall);

    expect(candidateOf(options)).toEqual(Option.some("m8"));
    expect(kept(options)).toEqual(Option.some(at(3.5)));
    expect(kept(options, NOT_AGREED)).toEqual(Option.none());
  });
});

describe("the agreement a Waiting on remembers", () => {
  const messages = [...AGREEMENT, ...CHATTER];
  const waiting = { ...agreedOnFriday, phase: "waiting" as const };

  it("is forgotten once the card left Agreed and Waiting on after it", () => {
    const cleared = Option.some({ atMs: at(5), evidenceAtMs: at(4.5) });

    expect(kept(over(messages, waiting, cleared))).toEqual(Option.none());
    expect(candidateOf(over(messages, waiting, cleared))).toEqual(Option.some("m6"));
  });

  it("compares backing messages with the clear's evidence, so a clear written later doesn't hide them", () => {
    const recordedWhileWaiting = { ...waiting, agreedAtMs: null };

    expect(
      kept(
        over(
          AGREEMENT,
          recordedWhileWaiting,
          Option.some({ atMs: at(3) + 10_000, evidenceAtMs: at(2.5) }),
        ),
      ),
    ).toEqual(Option.some(at(3)));
  });

  it("never treats the agreedAt kept after a reopen as a standing agreement", () => {
    expect(
      kept(
        over(
          messages,
          { ...waiting, agreedMessageId: null },
          Option.some({ atMs: at(5), evidenceAtMs: at(3.4) }),
        ),
      ),
    ).toEqual(Option.none());
  });

  it("dates the agreement at its backing when it was recorded, so a supporter's later ask still waits", () => {
    const options = over(
      [
        ...Array.take(AGREEMENT, 2),
        say("m3", "theo", "@kai sounds good, when does the rollout start?", {
          mentions: ["kai"],
        }),
      ],
      { ...agreedOnFriday, agreedAtMs: at(2.5) },
    );

    expect(kept(options)).toEqual(Option.some(at(2)));
  });
});

describe("whether a settled answer could change the card", () => {
  const messages = [...AGREEMENT, ...CHATTER];

  it("never asks while a machine-set Decided, Doing or Done holds the card", () => {
    for (const phase of ["decided", "doing", "done"] as const) {
      expect(candidateOf(over(messages, { ...discussing, phase }))).toEqual(Option.none());
    }
  });

  it("asks a person-set status only about agreement reached after it", () => {
    const person = { ...discussing, phaseSource: "person" as const };

    expect(candidateOf(over(messages, { ...person, phaseChangedAtMs: at(8) }))).toEqual(
      Option.none(),
    );
    expect(candidateOf(over(messages, { ...person, phaseChangedAtMs: at(6.5) }))).toEqual(
      Option.some("m6"),
    );
  });

  it("never asks again about the agreement it recorded, nor proposals from before it", () => {
    const reopened = { ...discussing, agreedAtMs: at(3.5) };

    expect(candidateOf(over(AGREEMENT, reopened))).toEqual(Option.none());
    expect(candidateOf(over(AGREEMENT, { ...discussing, agreedMessageId: "m1" }))).toEqual(
      Option.none(),
    );
  });
});

describe("the agreement a settled answer anchors on", () => {
  const messages = Array.appendAll(AGREEMENT, CHATTER);
  const options = over(messages, discussing);
  const asked = Option.getOrThrow(settledCandidate(options));
  const anchorFor = (evidenceMessageIds: ReadonlyArray<string>, base = options) =>
    Option.map(
      anchoredAgreement({
        ...base,
        messages,
        ask: { trigger: "candidate", candidate: asked },
        output: { agreed: true, statement: "Ship on Friday", evidenceMessageIds, confidence: 0.9 },
      }),
      ({ proposalId }) => proposalId,
    );

  it("takes the proposal the answer cites over the one it was asked about", () => {
    expect(anchorFor(["m1", "m2", "m3"])).toEqual(Option.some("m1"));
    expect(anchorFor(["m6", "m7"])).toEqual(Option.some("m6"));
  });

  it("keeps the asked proposal when the answer cites only its backing", () => {
    expect(anchorFor(["m7"])).toEqual(Option.some("m6"));
  });

  it("anchors nothing when the answer cites no agreement the rules can see", () => {
    expect(anchorFor(["m2"])).toEqual(Option.none());
    expect(anchorFor(["m4", "m5"])).toEqual(Option.none());
  });

  it("anchors nothing when the cited proposal's evidence is only its proposer", () => {
    expect(anchorFor(["m1"])).toEqual(Option.none());
  });

  it("never anchors on a proposal a later explicit proposal displaced", () => {
    const moved = over([...messages, MOVED[0]], discussing);

    expect(anchorFor(["m1", "m2", "m3"], moved)).toEqual(Option.none());
  });
});
