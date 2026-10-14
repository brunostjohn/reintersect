import type { ChatMessage } from "#contract/index";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { actOver } from "./acted.ts";
import { agreedCandidates, citedAgreement, latestAgreement } from "./agreed.ts";

const START = Date.parse("2026-10-05T09:00:00.000Z");

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(START + Number(id.slice(1)) * 60_000).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const PROPOSAL = say("m1", "kai", "we should retry webhooks for 24 hours, then dead letter them");

const candidatesOver = (messages: ReadonlyArray<ChatMessage>) =>
  agreedCandidates(actOver(messages));

describe("agreed candidates", () => {
  it("backs a proposal with agreement from someone else, keeping the evidence", () => {
    const [candidate] = candidatesOver([
      PROPOSAL,
      say("m2", "theo", "sounds good"),
      say("m3", "kai", "great, writing it up"),
    ]);

    expect(candidate).toMatchObject({
      proposalId: "m1",
      proposerId: "kai",
      supporters: ["theo"],
      evidenceMessageIds: ["m1", "m2"],
      disputed: false,
    });
  });

  it("never counts the proposer agreeing with themselves", () => {
    expect(candidatesOver([PROPOSAL, say("m2", "kai", "yeah I agree with myself")])).toEqual([]);
  });

  it("counts a thumbs-up from someone else on the proposal", () => {
    const [candidate] = candidatesOver([
      {
        ...PROPOSAL,
        reactions: [
          { emoji: "\u{1F44D}", actorIds: ["kai", "ada"] },
          { emoji: "\u{1F602}", actorIds: ["juno"] },
        ],
      },
    ]);

    expect(candidate?.supporters).toEqual(["ada"]);
    expect(candidate?.reactionSupporters).toEqual(["ada"]);
    expect(candidate?.evidenceMessageIds).toEqual(["m1"]);
  });

  it("takes an acknowledgement only when it answers the proposal", () => {
    expect(
      Array.map(candidatesOver([PROPOSAL, say("m2", "ada", "ok")]), ({ supporters }) => supporters),
    ).toEqual([["ada"]]);
    expect(
      candidatesOver([
        PROPOSAL,
        say("m2", "theo", "what about the replay button?"),
        say("m3", "ada", "thanks for the logs earlier"),
      ]),
    ).toEqual([]);
  });

  it("flags a proposal someone else disagreed with", () => {
    const acted = actOver([
      PROPOSAL,
      say("m2", "theo", "+1"),
      say("m3", "ada", "I don't think 24 hours is enough"),
    ]);

    expect(Array.map(agreedCandidates(acted), ({ disputed }) => disputed)).toEqual([true]);
    expect(latestAgreement(acted)).toEqual(Option.none());
  });

  it("only reports the latest open proposal as agreed", () => {
    const agreedFirst = actOver([PROPOSAL, say("m2", "theo", "sounds good")]);
    const reopened = actOver([
      PROPOSAL,
      say("m2", "theo", "sounds good"),
      say("m3", "ada", "how about we also email the admin"),
    ]);

    expect(Option.map(latestAgreement(agreedFirst), ({ proposalId }) => proposalId)).toEqual(
      Option.some("m1"),
    );
    expect(latestAgreement(reopened)).toEqual(Option.none());
  });
});

describe("proposals implied by someone else agreeing", () => {
  const proposalIds = (messages: ReadonlyArray<ChatMessage>) =>
    Array.map(candidatesOver(messages), ({ proposalId }) => proposalId);

  it("treats a plan someone else agrees with as the proposal", () => {
    const [candidate] = candidatesOver([
      say("m1", "theo", "final plan: launch Tuesday at noon, HN at 6am"),
      say("m2", "ada", "\u{1F44D}"),
    ]);

    expect(candidate).toMatchObject({ proposalId: "m1", proposerId: "theo", supporters: ["ada"] });
  });

  it("follows a reply to the message it agrees with", () => {
    expect(
      proposalIds([
        say("m1", "ada", "offer business at the team price if they renew for 2 years"),
        say("m2", "noor", "the ops lead was nicer than expected on the call"),
        say("m3", "theo", "I like that", { replyToId: "m1" }),
      ]),
    ).toEqual(["m1"]);
  });

  it("never implies a proposal from a thanks, a short reply, a request or a commitment", () => {
    expect(
      proposalIds([
        say("m1", "kai", "backfill finished on the prod snapshot just now"),
        say("m2", "ada", "thanks"),
      ]),
    ).toEqual([]);
    expect(proposalIds([say("m1", "kai", "12"), say("m2", "ada", "works for me")])).toEqual([]);
    expect(
      proposalIds([
        say("m1", "kai", "can you review my PR when you get a sec"),
        say("m2", "ada", "fine, I'll look"),
      ]),
    ).toEqual([]);
    expect(
      proposalIds([
        say("m1", "kai", "the checklist should read the invite_sent event too"),
        say("m2", "ada", "yeah I'll read it from the same event"),
      ]),
    ).toEqual([]);
  });

  it("keeps an agreement right after an explicit proposal on that proposal", () => {
    expect(
      Option.map(
        latestAgreement(
          actOver([
            PROPOSAL,
            say("m2", "mira", "the queue drains in about two minutes anyway"),
            say("m3", "theo", "sounds good"),
          ]),
        ),
        ({ proposalId }) => proposalId,
      ),
    ).toEqual(Option.some("m1"));
  });
});

describe("a short yes from the person a question or request was put to", () => {
  const backfill = [
    say("m1", "ada", "@Kai can we ship the reactions migration tonight?", { mentions: ["kai"] }),
    say("m3", "kai", "yep"),
    say("m5", "kai", "backfill is about 2 min on the prod snapshot"),
    say("m7", "ada", "\u{1F44D}"),
    say("m21", "kai", "@Ada want me to post in ops before I run it?", { mentions: ["ada"] }),
  ];

  it("answers the ask and backs nothing, while the thumbs-up still backs the plan", () => {
    expect(candidatesOver([...backfill, say("m22", "ada", "yes please")])).toMatchObject([
      { proposalId: "m5", supporters: ["ada"], evidenceMessageIds: ["m5", "m7"] },
    ]);
  });

  it("builds no agreement on the ask when a settled answer cites only the yes to it", () => {
    expect(citedAgreement(actOver(backfill), ["m1", "m3"])).toEqual(Option.none());
  });

  it("still backs with agreement words, and from someone who wasn't asked", () => {
    expect(candidatesOver([...backfill, say("m22", "ada", "yes, sounds good")])).toMatchObject([
      { proposalId: "m5", evidenceMessageIds: ["m5", "m7", "m22"] },
    ]);
    expect(candidatesOver([...backfill, say("m22", "theo", "yes please")])).toMatchObject([
      { proposalId: "m5", supporters: ["ada", "theo"], evidenceMessageIds: ["m5", "m7", "m22"] },
    ]);
  });
});
