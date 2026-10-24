import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  CLARIFICATION_QUOTE_MAX_CHARS,
  clarificationBrief,
  clarificationOpener,
  handoverQuote,
  INITIATION_NOTIFICATION_BODIES,
  INITIATION_TITLES,
  initiationBody,
} from "#memory/initiations/copy";

const COMMITMENT = { date: "2026-09-11", text: "Bruno ships the billing migration by Thursday." };

const EXPIRING = { date: "2026-09-24", text: "Bruno is on call until the end of September." };

const CONFLICT_LEFT = { date: "2026-08-02", text: "Mara owns onboarding." };

const CONFLICT_RIGHT = { date: "2026-09-12", text: "Devin owns onboarding." };

describe("initiationBody", () => {
  it("writes the commitment opener", () => {
    expect(
      initiationBody({ facts: [COMMITMENT], firstName: "Bruno", trigger: "commitment_due" }),
    ).toStrictEqual(
      Option.some(
        `Your agent opened this conversation for Bruno. A commitment they recorded is due today: "Bruno ships the billing migration by Thursday." (recorded 2026-09-11). Write the opener yourself: remind them in one or two sentences, ask whether it's done or what's in the way, and stop there. Don't mention memory, don't say this was automatic, and don't add anything else.`,
      ),
    );
  });

  it("writes the expiring opener", () => {
    expect(
      initiationBody({ facts: [EXPIRING], firstName: "Bruno", trigger: "core_fact_expiring" }),
    ).toStrictEqual(
      Option.some(
        `Your agent opened this conversation for Bruno. Something they told you stops being true on 2026-09-24: "Bruno is on call until the end of September.". Write the opener yourself: say what's about to lapse in one sentence, ask whether it still holds or what replaces it, and stop there. Don't mention memory and don't say this was automatic.`,
      ),
    );
  });

  it("writes the conflict opener from the two facts in order", () => {
    expect(
      initiationBody({
        facts: [CONFLICT_LEFT, CONFLICT_RIGHT],
        firstName: "Bruno",
        trigger: "work_fact_conflict",
      }),
    ).toStrictEqual(
      Option.some(
        `Your agent opened this conversation for Bruno. Two things the team recorded don't agree: "Mara owns onboarding." (2026-08-02) and "Devin owns onboarding." (2026-09-12). Write the opener yourself: lay out the two versions in plain words, ask which one is right today, and stop there. Don't name who said what, don't mention memory, and don't say this was automatic.`,
      ),
    );
  });

  it("passes on one note left in a call and several at once", () => {
    const note = {
      date: "2026-09-27",
      text: "Note for Fabia from Bruno: the pricing page needs the new tiers",
    };
    const second = { date: "2026-09-27", text: "Note for Fabia from Nadia: invoices went out" };

    expect(
      initiationBody({ facts: [note], firstName: "Fabia", trigger: "call_note" }),
    ).toStrictEqual(
      Option.some(
        `Your agent opened this conversation for Fabia. Someone left them a note during a call: "Note for Fabia from Bruno: the pricing page needs the new tiers" (2026-09-27). Write the opener yourself: pass the note on in plain words, saying who left it, ask whether they need anything to act on it, and stop there. Don't mention memory and don't say this was automatic.`,
      ),
    );
    expect(
      Option.map(
        initiationBody({ facts: [note, second], firstName: "Fabia", trigger: "call_note" }),
        (body) => body.includes(`"${second.text}" (2026-09-27)`) && body.includes("each note"),
      ),
    ).toStrictEqual(Option.some(true));
    expect(initiationBody({ facts: [], firstName: "Fabia", trigger: "call_note" })).toStrictEqual(
      Option.none(),
    );
    expect(INITIATION_TITLES.call_note).toBe("From your agent: a note someone left you in a call");
    expect(INITIATION_NOTIFICATION_BODIES.call_note).toBe("someone left you a note in a call");
  });

  it("never writes an opener for a private circle reply, which arrives already written", () => {
    expect(
      initiationBody({ facts: [], firstName: "Maya", trigger: "circle_private_reply" }),
    ).toStrictEqual(Option.none());
    expect(INITIATION_TITLES.circle_private_reply).toBe(
      "From your agent: what you asked about in a circle",
    );
    expect(INITIATION_NOTIFICATION_BODIES.circle_private_reply).toBe(
      "your agent sent you what it found",
    );
  });

  it("writes nothing when the facts a trigger needs are gone", () => {
    expect(
      initiationBody({ facts: [], firstName: "Bruno", trigger: "commitment_due" }),
    ).toStrictEqual(Option.none());
    expect(
      initiationBody({
        facts: [CONFLICT_LEFT],
        firstName: "Bruno",
        trigger: "work_fact_conflict",
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("handoverQuote", () => {
  const POST = [
    "Billing handover",
    "",
    "Morning all. Fabia takes over billing from today. Ping her for anything Stripe.",
  ].join("\n");

  it("picks the sentence that names the new holder", () => {
    expect(
      handoverQuote({ holderName: "Fabia Moreno", role: "billing", text: POST }),
    ).toStrictEqual(Option.some("Fabia takes over billing from today."));
  });

  it("falls back to the first line when nothing names the role", () => {
    expect(handoverQuote({ holderName: "Nobody", role: "payroll", text: POST })).toStrictEqual(
      Option.some("Billing handover"),
    );
  });

  it("writes nothing for an empty post", () => {
    expect(handoverQuote({ holderName: "Fabia", role: "billing", text: "   " })).toStrictEqual(
      Option.none(),
    );
  });

  it("clips a long line", () => {
    const long = `Fabia ${"x".repeat(400)}`;
    const quote = Option.getOrThrow(
      handoverQuote({ holderName: "Fabia", role: "billing", text: long }),
    );

    expect(quote.length).toBe(CLARIFICATION_QUOTE_MAX_CHARS + 3);
    expect(quote.endsWith("...")).toBe(true);
  });
});

describe("clarificationOpener", () => {
  it("pings the author, quotes the line, and asks one question", () => {
    expect(
      clarificationOpener({
        authorName: "Bruno St John",
        circleId: "team_1",
        circleName: "Platform",
        memberId: "member_1",
        question:
          "You wrote that Fabia takes over billing. Who is handing it over, you or someone else?",
        quote: "Fabia takes over billing from today.",
      }),
    ).toBe(
      [
        '<Mention type="person" id="member_1" /> in <Mention type="circle" id="team_1" /> you wrote:',
        "> Fabia takes over billing from today.",
        "You wrote that Fabia takes over billing. Who is handing it over, you or someone else?",
      ].join("\n\n"),
    );
  });
});

describe("clarificationBrief", () => {
  it("carries the post, the handover and the question it already asked", () => {
    const brief = clarificationBrief({
      authorName: "Bruno St John",
      candidateNames: ["Bruno St John", "Devin Alvarez"],
      circleId: "team_1",
      circleName: "Platform",
      newHolderName: "Fabia Moreno",
      postId: "post_1",
      postTitle: "Billing handover",
      question: "Who is handing it over?",
      quote: "Fabia takes over billing from today.",
      role: "billing",
    });

    expect(brief).toContain('<Mention type="conversation" id="post_1" />');
    expect(brief).toContain('<Mention type="circle" id="team_1" />');
    expect(brief).toContain(
      'Bruno St John wrote "Fabia takes over billing from today." there, handing billing to Fabia Moreno without saying who is handing it over.',
    );
    expect(brief).toContain("It could be Bruno St John or Devin Alvarez.");
    expect(brief).toContain('has already asked "Who is handing it over?"');
    expect(brief).toContain("Do not ask it again.");
  });

  it("says when nobody on record holds the role", () => {
    expect(
      clarificationBrief({
        authorName: "Bruno St John",
        candidateNames: [],
        circleId: "team_1",
        circleName: "Platform",
        newHolderName: "Fabia Moreno",
        postId: "post_1",
        postTitle: "Billing handover",
        question: "Who is handing it over?",
        quote: "Fabia takes over billing from today.",
        role: "billing",
      }),
    ).toContain("Nobody on record holds it.");
  });
});

describe("initiation titles", () => {
  it("titles a clarification and leaves the morning body to the clarification job", () => {
    expect(INITIATION_TITLES.memory_clarification).toBe(
      "From your agent: who is handing this role over?",
    );
    expect(
      initiationBody({ facts: [], firstName: "Bruno", trigger: "memory_clarification" }),
    ).toStrictEqual(Option.none());
  });
});
