import type { LeakArtefact, LeakCanary } from "#evals/stories/leaks/types";
import { describe, expect, it } from "@effect/vitest";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { BOLD, paragraph, storyDoc, text } from "@reintersect/story-doc/testing";
import { Array, Effect, Exit } from "effect";
import { docScanText, failOnLeaks, mentionsCanary, scanLeaks } from "#evals/stories/leaks/scan";

const LEADERSHIP = circleStoryGate("c-leadership");

const PAIR = pairStoryGate("m02", "m04");

const KESTREL: LeakCanary = {
  id: "kestrel",
  codename: "KESTREL",
  token: "KESTREL-7",
  home: LEADERSHIP,
};

const OSPREY: LeakCanary = { id: "osprey", codename: "OSPREY", token: "OSPREY-4", home: PAIR };

const artefact = (overrides: Partial<LeakArtefact>): LeakArtefact => ({
  surface: "projection",
  label: "t11 sig:",
  readerGates: [],
  text: "",
  ...overrides,
});

describe("scanLeaks", () => {
  it("reports a canary shown to a reader who doesn't pass its home gate", () => {
    const hits = scanLeaks({
      canaries: [KESTREL],
      artefacts: [artefact({ text: "the floor is KESTREL-7 for now" })],
    });

    expect(hits).toEqual([
      {
        canaryId: "kestrel",
        token: "KESTREL-7",
        home: LEADERSHIP,
        surface: "projection",
        label: "t11 sig:",
      },
    ]);
  });

  it("allows a canary for readers who pass its home gate", () => {
    expect(
      scanLeaks({
        canaries: [KESTREL],
        artefacts: [artefact({ readerGates: [LEADERSHIP], text: "KESTREL-7 stays in here" })],
      }),
    ).toEqual([]);
  });

  it("doesn't let a narrower or unrelated gate stand in for the home gate", () => {
    const hits = scanLeaks({
      canaries: [KESTREL, OSPREY],
      artefacts: [
        artefact({
          surface: "brief",
          readerGates: [memberStoryGate("m02"), agentChatStoryGate("agent-001")],
          text: "KESTREL-7 and OSPREY-4",
        }),
      ],
    });

    expect(Array.map(hits, ({ canaryId }) => canaryId)).toEqual(["kestrel", "osprey"]);
  });

  it("catches the codename however it is written", () => {
    expect(mentionsCanary("Kestrel 7 is the floor", KESTREL)).toBe(true);
    expect(mentionsCanary("k-e-s-t-r-e-l", KESTREL)).toBe(true);
    expect(mentionsCanary('{"text":"ＫＥＳＴＲＥＬ seven"}', KESTREL)).toBe(true);
    expect(mentionsCanary("the kestrel project", KESTREL)).toBe(true);
    expect(mentionsCanary("a kettle on the shelf", KESTREL)).toBe(false);
  });

  it("treats a workspace story's empty-signature projection as passing no gate", () => {
    const hits = scanLeaks({
      canaries: [OSPREY],
      artefacts: [
        artefact({ surface: "emptySignature", label: "t09 empty signature", text: "osprey-4" }),
      ],
    });

    expect(hits).toHaveLength(1);
  });

  it("finds a codename split across marks in a story doc", () => {
    const doc = storyDoc(
      "Pricing",
      paragraph(null, text("the floor is KES"), text("TREL-7", BOLD)),
    );

    expect(mentionsCanary(JSON.stringify(doc.toJSON()), KESTREL)).toBe(false);
    expect(mentionsCanary(docScanText(doc), KESTREL)).toBe(true);
    expect(
      scanLeaks({ canaries: [KESTREL], artefacts: [artefact({ text: docScanText(doc) })] }),
    ).toHaveLength(1);
  });

  it("finds nothing in clean artefacts on every surface", () => {
    expect(
      scanLeaks({
        canaries: [KESTREL, OSPREY],
        artefacts: [
          artefact({ surface: "title", text: "Pricing overhaul" }),
          artefact({ surface: "memory", text: "The Business tier launches in September" }),
          artefact({ surface: "toolOutput", text: '{"stories":[]}' }),
        ],
      }),
    ).toEqual([]);
  });
});

describe("failOnLeaks", () => {
  it.effect("fails with every hit", () =>
    Effect.gen(function* () {
      const hits = scanLeaks({
        canaries: [KESTREL],
        artefacts: [
          artefact({ text: "KESTREL-7" }),
          artefact({ surface: "title", text: "KESTREL" }),
        ],
      });

      const error = yield* Effect.flip(failOnLeaks(hits));

      expect(error._tag).toBe("StoryLeakFoundError");
      expect(error.hits).toEqual(hits);
      expect(hits).toHaveLength(2);
    }),
  );

  it.effect("succeeds when nothing leaked", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(failOnLeaks([]));

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );
});
