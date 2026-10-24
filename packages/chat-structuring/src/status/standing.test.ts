import type { ChatMessage, SettledOutput, SettledProposal } from "#contract/index";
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

const proposal = ({
  proposalId,
  ...rest
}: Partial<SettledProposal> & Pick<SettledProposal, "proposalId">): SettledProposal => ({
  proposalId,
  kind: "plan",
  commits: true,
  acceptanceIds: [],
  objectionIds: [],
  statement: "Ship on Friday",
  ...rest,
});

const answer = (...proposals: ReadonlyArray<SettledProposal>): SettledOutput => ({ proposals });

const NOT_AGREED = Option.some(answer());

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
  it("is asked about, and the chat agreement holds until the answer reopens it", () => {
    const options = over([...AGREEMENT, ...CHATTER, ...MOVED], agreedOnFriday);

    expect(candidateOf(options)).toEqual(Option.some("m8"));
    expect(kept(options)).toEqual(Option.some(at(3)));
    expect(
      kept(
        options,
        Option.some(
          answer(
            proposal({ proposalId: "m1", acceptanceIds: ["m2"], objectionIds: ["m8"] }),
            proposal({ proposalId: "m8", acceptanceIds: ["m9"] }),
          ),
        ),
      ),
    ).toEqual(Option.none());
    expect(
      kept(options, Option.some(answer(proposal({ proposalId: "m1", acceptanceIds: ["m2"] })))),
    ).toEqual(Option.some(at(3)));
  });

  it("keeps the chat agreement through a later proposal nobody backs, with nothing to ask", () => {
    const options = over([...AGREEMENT, ...CHATTER, MOVED[0]], agreedOnFriday);

    expect(candidateOf(options)).toEqual(Option.none());
    expect(kept(options)).toEqual(Option.some(at(3)));
  });

  it("reopens a call's agreement only when the settled task says it isn't agreed", () => {
    const options = over([...AGREEMENT, ...CHATTER, ...MOVED], fromCall);

    expect(candidateOf(options)).toEqual(Option.some("m8"));
    expect(kept(options)).toEqual(Option.some(at(3.5)));
    expect(kept(options, NOT_AGREED)).toEqual(Option.none());
    expect(
      kept(options, Option.some(answer(proposal({ proposalId: "m8", kind: "principle" })))),
    ).toEqual(Option.none());
    expect(
      kept(options, Option.some(answer(proposal({ proposalId: "m8", acceptanceIds: ["m9"] })))),
    ).toEqual(Option.some(at(3.5)));
  });
});

describe("a recorded chat agreement", () => {
  it("holds when the rules can't see its acceptance behind a newer open proposal", () => {
    const messages = [
      say("m1", "kai", "let's ship on Friday"),
      say("m3", "ada", "let's do Monday instead"),
      say("m5", "theo", "Friday works", { replyToId: "m1" }),
    ];
    const recorded = { ...agreedOnFriday, agreedAtMs: at(5.5), phaseChangedAtMs: at(5.5) };

    expect(kept(over(messages, recorded))).toEqual(Option.some(at(5.5)));
  });

  it("reopens only on pushback that replies to the proposal or its backing", () => {
    const objection = say("m8", "noor", "no, Friday clashes with the freeze", { replyToId: "m1" });
    const elsewhere = say("m8", "noor", "no, the checklist link is broken");

    expect(kept(over([...AGREEMENT, objection], agreedOnFriday))).toEqual(Option.none());
    expect(kept(over([...AGREEMENT, elsewhere], agreedOnFriday))).toEqual(Option.some(at(3)));
  });

  it("drops when the settled answer names it and it no longer passes the code gate", () => {
    const options = over([...AGREEMENT, ...CHATTER], agreedOnFriday);

    expect(
      kept(
        options,
        Option.some(
          answer(proposal({ proposalId: "m1", kind: "principle", acceptanceIds: ["m2"] })),
        ),
      ),
    ).toEqual(Option.none());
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
  const messages = [...AGREEMENT, ...CHATTER];
  const options = over(messages, discussing);
  const anchorFor = (output: SettledOutput, base = options) =>
    Option.map(anchoredAgreement({ ...base, output }), ({ candidate }) => candidate.proposalId);

  it("takes the proposal the answer names once someone else accepted it", () => {
    expect(anchorFor(answer(proposal({ proposalId: "m1", acceptanceIds: ["m2", "m3"] })))).toEqual(
      Option.some("m1"),
    );
  });

  it("builds the agreement from the named acceptances", () => {
    expect(
      Option.map(
        anchoredAgreement({
          ...options,
          output: answer(proposal({ proposalId: "m1", acceptanceIds: ["m3", "m2"] })),
        }),
        ({ candidate, proposal: named }) => ({
          evidence: candidate.evidenceMessageIds,
          supporters: candidate.supporters,
          statement: named.statement,
        }),
      ),
    ).toEqual(
      Option.some({
        evidence: ["m1", "m2", "m3"],
        supporters: ["theo", "ada"],
        statement: "Ship on Friday",
      }),
    );
  });

  it("takes the newest proposal that passes when the answer names several", () => {
    expect(
      anchorFor(
        answer(
          proposal({ proposalId: "m1", acceptanceIds: ["m2"] }),
          proposal({ proposalId: "m6", acceptanceIds: ["m7"] }),
          proposal({ proposalId: "m4", kind: "status_update", acceptanceIds: ["m5"] }),
        ),
      ),
    ).toEqual(Option.some("m6"));
  });

  it("anchors nothing the code gate turns down", () => {
    expect(anchorFor(answer())).toEqual(Option.none());
    expect(
      anchorFor(answer(proposal({ proposalId: "m1", kind: "principle", acceptanceIds: ["m2"] }))),
    ).toEqual(Option.none());
    expect(
      anchorFor(answer(proposal({ proposalId: "m1", commits: false, acceptanceIds: ["m2"] }))),
    ).toEqual(Option.none());
    expect(anchorFor(answer(proposal({ proposalId: "m1" })))).toEqual(Option.none());
  });

  it("keeps an agreement that a later proposal on something else doesn't object to", () => {
    const moved = over([...messages, MOVED[0]], discussing);

    expect(anchorFor(answer(proposal({ proposalId: "m1", acceptanceIds: ["m2"] })), moved)).toEqual(
      Option.some("m1"),
    );
    expect(
      anchorFor(
        answer(proposal({ proposalId: "m1", acceptanceIds: ["m2"], objectionIds: ["m8"] })),
        moved,
      ),
    ).toEqual(Option.none());
  });

  it("anchors only a proposal newer than a standing agreement", () => {
    const standing = over([...messages, ...MOVED], agreedOnFriday);

    expect(
      anchorFor(answer(proposal({ proposalId: "m1", acceptanceIds: ["m2"] })), standing),
    ).toEqual(Option.none());
    expect(
      anchorFor(answer(proposal({ proposalId: "m8", acceptanceIds: ["m9"] })), standing),
    ).toEqual(Option.some("m8"));
  });

  it("never anchors the recorded proposal again, nor a proposal from before agreedAt", () => {
    const named = answer(proposal({ proposalId: "m1", acceptanceIds: ["m2"] }));

    expect(anchorFor(named, over(messages, { ...discussing, agreedAtMs: at(3.5) }))).toEqual(
      Option.none(),
    );
    expect(anchorFor(named, over(messages, { ...discussing, agreedMessageId: "m1" }))).toEqual(
      Option.none(),
    );
  });

  it("never anchors while a machine-set Decided, Doing or Done holds the card", () => {
    const named = answer(proposal({ proposalId: "m1", acceptanceIds: ["m2"] }));

    for (const phase of ["decided", "doing", "done"] as const) {
      expect(anchorFor(named, over(messages, { ...discussing, phase }))).toEqual(Option.none());
    }
  });
});
