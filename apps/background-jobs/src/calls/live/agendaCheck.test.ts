import type { LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, Option } from "effect";
import { groundCoverage, groundQuote, quotableFinals } from "./agendaCheck";

const spoken = (
  seq: number,
  text: string,
  overrides: Partial<LiveTranscriptSegment> = {},
): LiveTranscriptSegment => ({
  id: `segment_${seq}`,
  seq,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  startMs: seq * 5000,
  endMs: seq * 5000 + 4000,
  text,
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "listen_session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 0,
  ...overrides,
});

const OWNER_ID = "question_last_0";
const LEGAL_ID = "question_last_1";

const FINALS = [
  spoken(1, "Okay so on billing, Grace owns the billing migration from now on."),
  spoken(2, "Great, and legal already reviewed the contract last week.", { name: "Grace" }),
];

describe("quotableFinals", () => {
  it("keeps only final lines with a seq", () => {
    const interim = { ...spoken(3, "Grace owns it"), final: false };
    const unsequenced = spoken(-1, "Grace owns it");

    expect(quotableFinals([interim, unsequenced, ...FINALS])).toStrictEqual(FINALS);
  });
});

describe("groundQuote", () => {
  it("finds the final that holds the quote word for word, loosely normalized", () => {
    expect(
      groundQuote({ quote: "“Grace   OWNS the billing migration.”", finals: FINALS }),
    ).toStrictEqual(Option.some(FINALS[0]));
  });

  it("refuses paraphrases, quotes joined across lines and quotes too short to mean anything", () => {
    expect(groundQuote({ quote: "Grace is the migration owner", finals: FINALS })).toStrictEqual(
      Option.none(),
    );
    expect(groundQuote({ quote: "from now on. Great, and legal", finals: FINALS })).toStrictEqual(
      Option.none(),
    );
    expect(groundQuote({ quote: "billing migration", finals: FINALS })).toStrictEqual(
      Option.none(),
    );
  });
});

describe("groundCoverage", () => {
  const handles = HashMap.make(["i1", OWNER_ID], ["i2", LEGAL_ID]);

  it("ticks grounded items once with the final's seq and clipped text", () => {
    const long = spoken(3, `Grace owns the billing migration ${"and more ".repeat(40)}`);

    expect(
      groundCoverage({
        covered: [
          { item: "i1", quote: "Grace owns the billing migration" },
          { item: "I1", quote: "Grace owns the billing migration" },
          { item: "i2", quote: "legal already reviewed the contract" },
        ],
        handles,
        finals: [long, ...FINALS],
      }),
    ).toStrictEqual([
      { itemId: OWNER_ID, seq: 3, quote: long.text.trim().slice(0, 240) },
      { itemId: LEGAL_ID, seq: 2, quote: FINALS[1]?.text },
    ]);
  });

  it("drops unknown ids and ungrounded quotes", () => {
    expect(
      groundCoverage({
        covered: [
          { item: "i9", quote: "Grace owns the billing migration" },
          { item: OWNER_ID, quote: "Grace owns the billing migration" },
          { item: "i2", quote: "legal said the contract is fine" },
        ],
        handles,
        finals: FINALS,
      }),
    ).toStrictEqual([]);
  });
});
