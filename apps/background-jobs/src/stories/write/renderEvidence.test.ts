import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryPromptLabels } from "#stories/write/renderEvidence";
import type { StoryEvidenceEntry } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { UNKNOWN_MEMBER_NAME } from "@reintersect/effect/utils";
import { Option } from "effect";
import { renderEvidence } from "#stories/write/renderEvidence";
import { CIRCLE_GATE, evidence, evidenceMap, OTHER_GATE, utc } from "#stories/write/testFixtures";

const LABELS: StoryPromptLabels = {
  people: new Map([
    ["member_ana", "Ana"],
    ["member_kai", "Kai"],
  ]),
  gates: new Map([[CIRCLE_GATE, "Design"]]),
};

const EVERYTHING = () => true;

const render = (
  entries: ReadonlyArray<StoryEvidenceEntry>,
  covered: (gate: StoryGate | null) => boolean = EVERYTHING,
) => renderEvidence({ evidence: evidenceMap(entries), covered, labels: LABELS }).split("\n");

describe("renderEvidence", () => {
  it("lists new evidence, then evidence the story cites, each in key order", () => {
    expect(
      render([
        evidence("e10", {
          authorMemberId: "member_kai",
          at: utc("2026-10-22T08:00:00.000Z"),
          excerpt: "Kai asked for a new beta icon.",
        }),
        evidence("a2", {
          kind: "decision",
          authorMemberId: "member_ana",
          at: utc("2026-10-05T08:00:00.000Z"),
          excerpt: "Ship the beta before the public launch.",
        }),
        evidence("e2", { authorMemberId: "member_ana" }),
        evidence("a1", {
          authorMemberId: "member_kai",
          at: utc("2026-10-02T16:30:00.000Z"),
          excerpt: "We picked the new pricing.",
        }),
      ]),
    ).toStrictEqual([
      "New since the last update:",
      'e2 · message · Ana · 23 Oct · "The launch moved to Friday."',
      'e10 · message · Kai · 22 Oct · "Kai asked for a new beta icon."',
      "",
      "Already cited in the story:",
      'a1 · message · Kai · 2 Oct · "We picked the new pricing."',
      'a2 · Decision · Ana · 5 Oct · "Ship the beta before the public launch."',
    ]);
  });

  it("shows the phase of status changes and cards and leaves out a missing author", () => {
    expect(
      render([
        evidence("e1", {
          kind: "statusChange",
          phase: "doing",
          authorMemberId: null,
          excerpt: "Moved to doing once the beta build passed.",
        }),
        evidence("e2", {
          kind: "cardLine",
          phase: "waiting",
          authorMemberId: null,
          excerpt: "Waiting on Kai for the icon.",
        }),
      ]),
    ).toStrictEqual([
      "New since the last update:",
      'e1 · status change (Doing) · 23 Oct · "Moved to doing once the beta build passed."',
      'e2 · card (Waiting) · 23 Oct · "Waiting on Kai for the icon."',
      "",
      "Already cited in the story: none.",
    ]);
  });

  it("marks private evidence with its group and falls back for unlisted people and groups", () => {
    expect(
      render([
        evidence("e1", { gate: CIRCLE_GATE, authorMemberId: "member_kai" }),
        evidence("e2", { gate: OTHER_GATE, authorMemberId: "member_zed" }),
      ]),
    ).toStrictEqual([
      "New since the last update:",
      'e1 · message · Kai · 23 Oct · private to Design · "The launch moved to Friday."',
      `e2 · message · ${UNKNOWN_MEMBER_NAME} · 23 Oct · private to ${OTHER_GATE} · "The launch moved to Friday."`,
      "",
      "Already cited in the story: none.",
    ]);
  });

  it("names an imported or outside author who has no member id", () => {
    expect(
      render([
        evidence("e1", { authorMemberId: null, authorName: "Priya from Slack" }),
        evidence("e2", { authorMemberId: "member_kai", authorName: "Kai from Slack" }),
      ]),
    ).toStrictEqual([
      "New since the last update:",
      'e1 · message · Priya from Slack · 23 Oct · "The launch moved to Friday."',
      'e2 · message · Kai · 23 Oct · "The launch moved to Friday."',
      "",
      "Already cited in the story: none.",
    ]);
  });

  it("leaves out evidence the pass doesn't cover", () => {
    const lines = render(
      [
        evidence("e1", { authorMemberId: "member_ana" }),
        evidence("e2", { gate: OTHER_GATE, excerpt: "The other circle is hiring." }),
        evidence("a1", { gate: OTHER_GATE, excerpt: "The other circle picked a vendor." }),
      ],
      (gate) => gate === null || gate === CIRCLE_GATE,
    );

    expect(lines).toStrictEqual([
      "New since the last update:",
      'e1 · message · Ana · 23 Oct · "The launch moved to Friday."',
      "",
      "Already cited in the story: none.",
    ]);
  });

  it("names who spoke a call line, with probably after a guessed voice", () => {
    expect(
      render([
        evidence("e1", {
          kind: "callSegment",
          authorMemberId: null,
          excerpt: "Fabia Rossi (probably): Friday works. Voice 2: Ship it.",
          speakers: [
            {
              name: "Fabia Rossi",
              personId: "person_fabia",
              credit: "probable",
              labeledAt: Option.none(),
            },
            { name: "Voice 2", personId: null, credit: "unknown", labeledAt: Option.none() },
          ],
        }),
      ])[1],
    ).toBe(
      'e1 · call · Fabia Rossi (probably), Voice 2 · 23 Oct · "Fabia Rossi (probably): Friday works. Voice 2: Ship it."',
    );
  });

  it("marks the messages a message run may quote", () => {
    expect(
      render([
        evidence("e1", {
          authorMemberId: "member_ana",
          provenance: { kind: "reply", ref: "reply_1", quote: null },
          run: { kind: "circle", teamId: "team_1" },
          at: utc("2026-10-22T08:00:00.000Z"),
          excerpt: "We ship Friday.",
        }),
        evidence("e2", {
          authorMemberId: "member_kai",
          at: utc("2026-10-22T09:00:00.000Z"),
          excerpt: "Opening the Conversation.",
        }),
      ]),
    ).toStrictEqual([
      "New since the last update:",
      'e1 · message, quotable · Ana · 22 Oct · "We ship Friday."',
      'e2 · message · Kai · 22 Oct · "Opening the Conversation."',
      "",
      "Already cited in the story: none.",
    ]);
  });

  it("keeps each entry on one line", () => {
    expect(
      render([
        evidence("e1", { authorMemberId: "member_ana", excerpt: "  Line one.\n\nLine   two.  " }),
      ])[1],
    ).toBe('e1 · message · Ana · 23 Oct · "Line one. Line two."');
  });

  it("says none when there's no evidence", () => {
    expect(render([])).toStrictEqual([
      "New since the last update: none.",
      "",
      "Already cited in the story: none.",
    ]);
  });
});
