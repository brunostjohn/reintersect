import type { AbsentMemberTopics, DecideNudgesOptions } from "./nudgeGate";
import type { CallMoment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { decideNudges } from "./nudgeGate";

const absentMember = (
  memberId: string,
  entities: ReadonlyArray<string>,
  away = false,
): AbsentMemberTopics => ({
  memberId,
  firstName: memberId.replace("mem_", ""),
  away,
  entities,
  ownerships: [],
});

const moment = (text: string, atMs: number): CallMoment => ({
  id: `segment_${atMs}_agreement`,
  kind: "agreement",
  atMs,
  seq: atMs / 1000,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  text,
  mentionedMemberId: null,
});

const PRICING = moment("So we agree, the pricing page ships on Friday.", 64_000);

const decide = (options: Partial<DecideNudgesOptions>) =>
  decideNudges({
    absent: [],
    confirmed: ["pricing page"],
    moments: [PRICING],
    headline: Option.none(),
    ...options,
  });

describe("decideNudges", () => {
  it("nudges an absent member when the room names one of their entities", () => {
    const nudges = decide({ absent: [absentMember("mem_nadia", ["pricing page", "billing"])] });

    expect(nudges).toStrictEqual([
      {
        memberId: "mem_nadia",
        firstName: "nadia",
        entity: "pricing page",
        quote: "So we agree, the pricing page ships on Friday.",
        reason: "topic",
        away: false,
      },
    ]);
  });

  it.each([
    {
      case: "the entity is not theirs",
      absent: [absentMember("mem_nadia", ["billing"])],
      confirmed: ["pricing page"],
      moments: [PRICING],
      headline: Option.none<string>(),
    },
    {
      case: "the entity was heard but no moment or headline names it",
      absent: [absentMember("mem_nadia", ["pricing page"])],
      confirmed: ["pricing page"],
      moments: [moment("Let's move on to hiring.", 64_000)],
      headline: Option.some("on hiring now"),
    },
    {
      case: "a moment names their entity but the minute never confirmed it",
      absent: [absentMember("mem_nadia", ["pricing page"])],
      confirmed: ["billing"],
      moments: [PRICING],
      headline: Option.none<string>(),
    },
    {
      case: "the name only appears inside a longer word",
      absent: [absentMember("mem_nadia", ["ops"])],
      confirmed: ["ops"],
      moments: [moment("The shops rollout slipped a week.", 64_000)],
      headline: Option.none<string>(),
    },
  ])("stays silent when $case", ({ absent, confirmed, headline, moments }) => {
    expect(decideNudges({ absent, confirmed, headline, moments })).toStrictEqual([]);
  });

  it("falls back to the headline and quotes it when no moment names the entity", () => {
    const [nudge] = decide({
      absent: [absentMember("mem_nadia", ["pricing page"], true)],
      moments: [],
      headline: Option.some("on the pricing page now"),
    });

    expect(nudge).toMatchObject({ quote: "on the pricing page now", away: true });
  });

  it("quotes the newest moment that names the entity", () => {
    const [nudge] = decide({
      absent: [absentMember("mem_nadia", ["pricing page"])],
      moments: [PRICING, moment("I'll redo the pricing page copy tonight.", 90_000)],
    });

    expect(nudge?.quote).toBe("I'll redo the pricing page copy tonight.");
  });

  it("nudges at most two members a minute, highest overlap first", () => {
    const nudges = decide({
      absent: [
        absentMember("mem_grace", ["pricing page"]),
        absentMember("mem_nadia", ["pricing page", "billing", "stripe"]),
        absentMember("mem_omar", ["pricing page", "billing"]),
      ],
      confirmed: ["pricing page", "billing", "stripe"],
    });

    expect(nudges.map(({ memberId }) => memberId)).toStrictEqual(["mem_nadia", "mem_omar"]);
  });
});
