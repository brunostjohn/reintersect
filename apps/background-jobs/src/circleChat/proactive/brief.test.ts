import type { BriefLine, CallEvidence, DetectionSignals, PersonLead } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, String } from "effect";
import { UNPROMPTED_BRIEF_MAX_CHARS } from "#circleAgent/unpromptedTypes";
import { buildBrief, fitBrief } from "./brief.ts";
import { BRIEF_ELLIPSIS, callLine, cited, kept } from "./briefLines.ts";
import { hoursAgo, PROACTIVE_NOW, seedProactive } from "./testFixtures.ts";
import { LeadSource, SceneCandidate } from "./types.ts";

const longLine = (label: string, length: number): BriefLine =>
  cited(`${label} ${"x".repeat(length)}`, Option.some(`https://reintersect.test/${label}`));

const CALL: CallEvidence = {
  callId: "call-1",
  segmentId: "callturn_call-1_4",
  postId: "call-post",
  title: "Weekly sync",
  text: "We moved the export job to the new queue last Tuesday.",
  speakerName: Option.some("Fabia"),
  speakerProbable: false,
  speakerMemberId: Option.some(FABIA_MEMBER_ID),
  permalink: "https://reintersect.test/call-1",
  score: 0.8,
};

const lead = (memberId: string, score: number): PersonLead => ({
  memberId,
  score,
  source: LeadSource.Call({ title: CALL.title, permalink: CALL.permalink }),
});

const signalsWith = (leads: ReadonlyArray<PersonLead>): DetectionSignals => ({
  subject: {
    postId: "post-exports",
    circle: { id: "circle-1", slug: "ops", name: "Ops" },
    card: {
      postId: "post-exports",
      teamId: "circle-1",
      titleText: "Acme exports",
      phase: "discussing",
      phaseChangedAtMs: PROACTIVE_NOW,
      lastMessageAtMs: PROACTIVE_NOW,
      revision: 1,
      decided: false,
      agreedMessageId: null,
      agreedAtMs: null,
      agreedStatement: null,
    },
    title: "Acme exports",
    anchor: Option.none(),
    queryText: "Acme exports",
    permalink: "https://reintersect.test/post-exports",
  },
  scenes: [],
  leads,
  privacy: false,
});

describe("fitBrief", () => {
  it("keeps the required lines and drops trailing evidence to stay inside the bound", () => {
    const required = [kept(longLine("why", 200)), kept(longLine("conversation", 200))];
    const optional = Array.map(Array.range(1, 20), (index) => longLine(`lead-${index}`, 500));
    const { text, citations } = fitBrief([...required, ...optional]);

    expect(text.length).toBeLessThanOrEqual(UNPROMPTED_BRIEF_MAX_CHARS);
    expect(text).toContain("why x");
    expect(text).toContain("conversation x");
    expect(text).toContain("lead-1 x");
    expect(text).not.toContain("lead-20 x");
    expect(citations).toContain("https://reintersect.test/why");
    expect(citations).not.toContain("https://reintersect.test/lead-20");
  });

  it("cuts required lines that alone run past the bound and marks the cut", () => {
    const { text } = fitBrief([kept(longLine("why", UNPROMPTED_BRIEF_MAX_CHARS * 2))]);

    expect(text).toHaveLength(UNPROMPTED_BRIEF_MAX_CHARS);
    expect(String.endsWith(BRIEF_ELLIPSIS)(text)).toBe(true);
  });
});

describe("callLine", () => {
  it("says a guessed voice is probably that person and never states it as fact", () => {
    expect(callLine(CALL).text).toContain('Fabia said "We moved the export job');
    expect(callLine({ ...CALL, speakerProbable: true }).text).toContain(
      'Fabia (probably) said "We moved the export job',
    );
    expect(callLine({ ...CALL, speakerName: Option.none() }).text).toContain("someone said");
  });
});

describe("buildBrief", () => {
  it.effect(
    "names only people who can still be mentioned and lists them as candidates",
    () =>
      Effect.gen(function* () {
        yield* seedProactive({
          at: hoursAgo(2),
          teamId: FRENS_TEAM_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });
        yield* seedProactive({
          at: hoursAgo(3),
          teamId: FRENS_TEAM_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });

        const detection = yield* buildBrief({
          organizationId: REINTERSECT_ORG_ID,
          act: "unanswered",
          signals: signalsWith([lead(AUSTIN_MEMBER_ID, 0.9), lead(FABIA_MEMBER_ID, 0.8)]),
          scene: SceneCandidate.call_recall({ strength: CALL.score, segment: CALL }),
          reopens: Option.none(),
          evidence: [],
          nowMs: PROACTIVE_NOW,
        });

        expect(detection.verdict).toBe("scheduled");
        expect(detection.candidateMemberIds).toEqual([FABIA_MEMBER_ID]);
        expect(detection.brief).toContain("Who might know: Fabia");
        expect(detection.brief).not.toContain("Austin");
        expect(detection.brief).toContain("Why now: This came up on a call");
        expect(detection.citations).toContain(CALL.permalink);
        expect(detection.brief.length).toBeLessThanOrEqual(UNPROMPTED_BRIEF_MAX_CHARS);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
