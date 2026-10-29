import type { StoryBriefModelOutput } from "./prompt.ts";
import type { StoryBriefNowLine, StoryBriefStory, StoryBriefViewer } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option } from "effect";
import { briefMaterialOf, briefReadOf } from "./material.ts";
import { storyBriefNotes } from "./notes.ts";
import { briefReadKey } from "./now.ts";
import { draftBriefSentences, sentencesVisibleTo } from "./sentences.ts";

const AT = new Date("2026-10-23T09:00:00.000Z");

const NOW_MS = Date.parse("2026-10-24T04:05:00.000Z");

const PRIVATE = circleStoryGate("circle-private");

const LAUNCH = circleStoryGate("circle-launch");

const LEADS = circleStoryGate("circle-leads");

const STORY: StoryBriefStory = {
  id: "story-pricing",
  title: "Pricing <script>",
  audience: StoryAudience.Workspace(),
  phase: "waiting",
  phaseChangedAt: AT,
  waitingOn: ["Grace"],
  whereStands: Option.some({
    text: "Annual plans are agreed.",
    refs: [
      { kind: "decision", id: "decision-annual" },
      { kind: "decision", id: "decision-private" },
    ],
  }),
  lastActivityAt: AT,
  docGates: [PRIVATE],
  sources: [
    {
      ref: { kind: "decision", id: "decision-annual" },
      gate: Option.none(),
      at: AT,
      moment: Option.some("Decision: Annual plans"),
    },
    {
      ref: { kind: "conversation", id: "post-review" },
      gate: Option.none(),
      at: AT,
      moment: Option.none(),
    },
    {
      ref: { kind: "decision", id: "decision-private" },
      gate: Option.some(PRIVATE),
      at: AT,
      moment: Option.some("Decision: Private discount"),
    },
  ],
  phaseChanges: [
    {
      from: Option.some("doing"),
      to: "waiting",
      at: AT,
      why: Option.some("Grace has to sign off."),
      refs: [],
    },
  ],
};

const viewer = (gates: StoryBriefViewer["gates"]): StoryBriefViewer => ({
  memberId: "m1",
  key: "key",
  stories: [STORY],
  gates,
});

const DISCOUNT_LINE = "Finance wants a fifteen percent annual discount for Acme.";

const INSIDER_NOW: ReadonlyArray<StoryBriefNowLine> = [
  { text: "Annual plans are agreed for every customer.", refs: [], gates: [] },
  {
    text: DISCOUNT_LINE,
    refs: [{ kind: "decision", id: "decision-private" }],
    gates: [PRIVATE],
  },
];

const MIXED_LINE = "The launch waits on the Acme discount and the legal review.";

const insiderMaterial = (now: ReadonlyArray<StoryBriefNowLine> = INSIDER_NOW) => {
  const insider = viewer([PRIVATE]);

  return briefMaterialOf({
    viewer: insider,
    nowLines: HashMap.make([briefReadKey(briefReadOf(insider, STORY)), now]),
    messagePosts: HashMap.empty(),
    nowMs: NOW_MS,
  });
};

const said = (text: string, evidence: ReadonlyArray<string>): StoryBriefModelOutput => ({
  sections: [{ kind: "waiting", sentences: [{ text, stories: ["s1"], evidence }] }],
});

const gatesOf = (material: ReturnType<typeof briefMaterialOf>, output: StoryBriefModelOutput) =>
  Array.map(draftBriefSentences(material.handles, output), ({ gates }) => gates);

describe("briefMaterialOf", () => {
  it("shows a viewer only the sources and Now they pass, with handles for each", () => {
    const outsider = viewer([]);
    const nowLines = HashMap.make([
      briefReadKey(briefReadOf(outsider, STORY)),
      [
        {
          text: "Grace is reviewing the plan.",
          refs: [{ kind: "reply" as const, id: "reply-1" }],
          gates: [],
        },
      ],
    ]);

    const material = briefMaterialOf({
      viewer: outsider,
      nowLines,
      messagePosts: HashMap.make(["reply-1", "post-review"]),
      nowMs: NOW_MS,
    });

    expect(material.user).toContain("Today: 2026-10-24");
    expect(material.user).toContain('"text":"Grace is reviewing the plan.","evidence":["e2"]');
    expect(material.user).toContain('"text":"Annual plans are agreed.","evidence":["e1"]');
    expect(material.user).toContain("Decision: Annual plans");
    expect(material.user).not.toContain("Private discount");
    expect(material.user).not.toContain("decision-private");
    expect(material.user).not.toContain("<script>");
    expect(HashMap.size(material.handles.evidence)).toBe(2);
    expect(
      Option.map(HashMap.get(material.handles.evidence, "e2"), ({ ref }) => ref),
    ).toStrictEqual(Option.some({ kind: "conversation", id: "post-review" }));
    expect(HashMap.get(material.handles.stories, "s1")).toStrictEqual(
      Option.some({ id: STORY.id, title: STORY.title, gates: [], shownGates: [] }),
    );
    expect(HashMap.size(material.handles.lines)).toBe(0);
    expect(material.handles.wording).toStrictEqual([]);
  });

  it("reads a story through the gates the viewer passes and lists the private evidence", () => {
    const insider = viewer([PRIVATE]);

    expect(briefReadOf(insider, STORY)).toStrictEqual({ storyId: STORY.id, gates: [PRIVATE] });
    expect(briefReadOf(viewer([]), STORY)).toStrictEqual({ storyId: STORY.id, gates: [] });

    const material = briefMaterialOf({
      viewer: insider,
      nowLines: HashMap.empty(),
      messagePosts: HashMap.empty(),
      nowMs: NOW_MS,
    });

    expect(material.user).toContain("Private discount");
    expect(material.user).toContain('"text":"Annual plans are agreed.","evidence":["e1","e3"]');
    expect(HashMap.size(material.handles.evidence)).toBe(3);
    expect(
      Option.map(HashMap.get(material.handles.evidence, "e3"), ({ gates }) => gates),
    ).toStrictEqual(Option.some([PRIVATE]));
    expect(
      Option.map(HashMap.get(material.handles.evidence, "e1"), ({ gates }) => gates),
    ).toStrictEqual(Option.some([]));
    expect(
      Option.map(HashMap.get(material.handles.stories, "s1"), ({ gates }) => gates),
    ).toStrictEqual(Option.some([]));
    expect(
      Option.map(HashMap.get(material.handles.stories, "s1"), ({ shownGates }) => shownGates),
    ).toStrictEqual(Option.some([PRIVATE]));
  });

  it("gates every sentence about a story whose audience is one private place", () => {
    const launch: StoryBriefStory = {
      ...STORY,
      id: "story-launch",
      audience: StoryAudience.Gated({ gate: LAUNCH }),
      docGates: [],
      sources: [],
    };

    const material = briefMaterialOf({
      viewer: { ...viewer([]), stories: [launch] },
      nowLines: HashMap.empty(),
      messagePosts: HashMap.empty(),
      nowMs: NOW_MS,
    });

    expect(
      Option.map(HashMap.get(material.handles.stories, "s1"), ({ gates }) => gates),
    ).toStrictEqual(Option.some([LAUNCH]));
  });

  it("gives a private Now line its own id and gate, and leaves open Now lines without one", () => {
    const material = insiderMaterial();

    expect(material.user).toContain(
      '"text":"Annual plans are agreed for every customer.","evidence":[]',
    );
    expect(material.user).toContain(`"id":"n1","text":"${DISCOUNT_LINE}","evidence":["e3"]`);
    expect(
      Option.map(HashMap.get(material.handles.lines, "n1"), ({ gates }) => gates),
    ).toStrictEqual(Option.some([PRIVATE]));
    expect(
      Option.exists(HashMap.get(material.handles.lines, "n1"), ({ storyIds }) =>
        HashSet.has(storyIds, STORY.id),
      ),
    ).toBe(true);
    expect(HashMap.size(material.handles.lines)).toBe(1);
  });
});

describe("brief sentence locks and access from the material", () => {
  const PAIR_LINE = "Acme asked Grace for 15% off before they sign.";
  const material = insiderMaterial([
    { text: "Annual plans are agreed for every customer.", refs: [], gates: [] },
    { text: PAIR_LINE, refs: [], gates: [PRIVATE] },
  ]);

  it("locks an uncited paraphrase that repeats a private number", () => {
    const drafted = draftBriefSentences(
      material.handles,
      said("Pricing could drop by 15% for one large customer.", []),
    );

    expect(Array.map(drafted, ({ gates, accessGates }) => [gates, accessGates])).toStrictEqual([
      [[PRIVATE], [PRIVATE]],
    ]);
  });

  it("treats Reintersect and calendar words as open even when only a private line has them", () => {
    const calendar = insiderMaterial([
      { text: "Annual plans are agreed for every customer.", refs: [], gates: [] },
      { text: "Reintersect owes Acme the renewal terms by October.", refs: [], gates: [PRIVATE] },
    ]);
    const drafted = draftBriefSentences(
      calendar.handles,
      said("Reintersect plans to settle pricing in October.", []),
    );

    expect(Array.map(drafted, ({ gates }) => gates)).toStrictEqual([[]]);
  });

  it("leaves an uncited paraphrase with no distinctive detail unlocked, yet keeps its access gate and refilters it", () => {
    const drafted = draftBriefSentences(
      material.handles,
      said("Pricing may get cheaper for one large customer.", []),
    );
    const readable = HashSet.make("story:story-pricing");

    expect(Array.map(drafted, ({ gates, accessGates }) => [gates, accessGates])).toStrictEqual([
      [[], [PRIVATE]],
    ]);
    expect(
      sentencesVisibleTo({ sentences: drafted, readable, passes: (gate) => gate === PRIVATE }),
    ).toStrictEqual(drafted);
    expect(sentencesVisibleTo({ sentences: drafted, readable, passes: () => false })).toStrictEqual(
      [],
    );
  });
});

describe("brief sentence gates from the material", () => {
  it("gives a Now sentence that mixes open and private runs one id with every gate, shown whole to readers who pass them", () => {
    const material = insiderMaterial([
      { text: "Annual plans are agreed for every customer.", refs: [], gates: [] },
      { text: MIXED_LINE, refs: [], gates: [LEADS, PRIVATE] },
    ]);

    expect(material.user).toContain(`"id":"n1","text":"${MIXED_LINE}","evidence":[]`);
    expect(
      Option.map(HashMap.get(material.handles.lines, "n1"), ({ gates }) => gates),
    ).toStrictEqual(Option.some([LEADS, PRIVATE]));
    expect(gatesOf(material, said("Pricing waits on the launch.", ["n1"]))).toStrictEqual([
      [LEADS, PRIVATE],
    ]);
    expect(
      gatesOf(material, said("Pricing waits while the launch waits on the Acme discount.", [])),
    ).toStrictEqual([[LEADS, PRIVATE]]);
  });

  it("leaves a sentence on a workspace story with private sections, sources and Now lines unlocked", () => {
    expect(
      gatesOf(insiderMaterial(), said("Pricing settled on annual plans.", ["e1"])),
    ).toStrictEqual([[]]);
  });

  it("locks a sentence that cites a private Now line or private evidence with that gate", () => {
    const material = insiderMaterial();

    expect(gatesOf(material, said("Pricing waits on Finance.", ["n1"]))).toStrictEqual([[PRIVATE]]);
    expect(gatesOf(material, said("Pricing has a private discount.", ["e3"]))).toStrictEqual([
      [PRIVATE],
    ]);
  });

  it("locks a sentence that reuses a private Now line's words without citing it, after one note", () => {
    const material = insiderMaterial();
    const reused = "Pricing waits because Finance wants a fifteen percent annual discount.";

    expect(storyBriefNotes(material.handles)(said(reused, []))).toContain(
      "Sentence 1 of the waiting section uses the words of n1 without citing it. Put n1 in evidence and list the story it belongs to.",
    );
    expect(gatesOf(material, said(reused, []))).toStrictEqual([[PRIVATE]]);
  });

  it("locks a sentence that reuses a circle story's words without listing that story", () => {
    const launch: StoryBriefStory = {
      ...STORY,
      id: "story-launch",
      title: "June launch",
      audience: StoryAudience.Gated({ gate: LAUNCH }),
      whereStands: Option.some({
        text: "The launch date moved to the second week of June.",
        refs: [],
      }),
      docGates: [],
      sources: [],
    };
    const material = briefMaterialOf({
      viewer: { ...viewer([]), stories: [STORY, launch] },
      nowLines: HashMap.empty(),
      messagePosts: HashMap.empty(),
      nowMs: NOW_MS,
    });
    const reused = "Pricing waits while the launch date moved to the second week.";

    expect(storyBriefNotes(material.handles)(said(reused, []))).toContain(
      "Sentence 1 of the waiting section uses the words of s2 without listing it. Put s2 in stories.",
    );
    expect(gatesOf(material, said(reused, []))).toStrictEqual([[LAUNCH]]);
    expect(gatesOf(material, said("Pricing waits on Grace.", []))).toStrictEqual([[]]);
  });
});
