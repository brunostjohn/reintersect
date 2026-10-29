import type { StoryRecentEdit } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { Option, String } from "effect";
import { renderEdits, renderGuidance } from "#stories/write/renderSteering";
import { utc } from "#stories/write/testFixtures";
import { StoryGuidanceOrigin } from "#stories/write/types";

const edit = (overrides: Partial<StoryRecentEdit> = {}): StoryRecentEdit => ({
  kind: "edit",
  name: "Ana",
  blockId: Option.some("p3"),
  instruction: Option.none(),
  before: Option.none(),
  after: Option.none(),
  at: utc("2026-10-03T09:00:00.000Z"),
  ...overrides,
});

describe("renderGuidance", () => {
  it("renders one keyed line per guidance line with where it came from", () => {
    expect(
      renderGuidance([
        {
          kind: "instruction",
          text: "Keep Now about the launch.",
          assertedAt: Option.none(),
          origin: StoryGuidanceOrigin.Steer({
            name: "Ana",
            kind: "edit",
            at: utc("2026-10-03T09:00:00.000Z"),
          }),
        },
        {
          kind: "fact",
          text: "The launch is on Friday.",
          assertedAt: Option.some(utc("2026-10-04T09:00:00.000Z")),
          origin: StoryGuidanceOrigin.Person({ name: "Kai", at: utc("2026-10-05T09:00:00.000Z") }),
        },
        {
          kind: "preference",
          text: "Short sentences.",
          assertedAt: Option.none(),
          origin: StoryGuidanceOrigin.Distilled({ at: utc("2026-10-06T09:00:00.000Z") }),
        },
      ]),
    ).toBe(
      [
        "- [g1] instruction, from Ana's edit on 3 Oct: Keep Now about the launch.",
        "- [g2] fact as of 4 Oct, written by Kai on 5 Oct: The launch is on Friday.",
        "- [g3] preference, distilled on 6 Oct: Short sentences.",
      ].join("\n"),
    );
  });

  it("renders nothing when there is no guidance", () => {
    expect(renderGuidance([])).toBe("");
  });
});

describe("renderEdits", () => {
  it("renders edits, deletions and requests as plain lines", () => {
    expect(
      renderEdits([
        edit({ before: Option.some("Old line."), after: Option.some("New line.") }),
        edit({
          name: "Kai",
          blockId: Option.some("p4"),
          before: Option.some("Beta ships first."),
          at: utc("2026-10-04T09:00:00.000Z"),
        }),
        edit({
          kind: "prompt",
          blockId: Option.none(),
          instruction: Option.some("Make it shorter."),
          at: utc("2026-10-05T09:00:00.000Z"),
        }),
      ]),
    ).toBe(
      [
        `- Ana's edit on p3 on 3 Oct: "Old line." became "New line."`,
        `- Kai's edit on p4 on 4 Oct: deleted "Beta ships first."`,
        `- Ana's request on 5 Oct: asked "Make it shorter."`,
      ].join("\n"),
    );
  });

  it("clips long text", () => {
    const rendered = renderEdits([edit({ before: Option.some(String.repeat(300)("word ")) })]);

    expect(rendered.length).toBeLessThan(260);
    expect(rendered.endsWith(`…"`)).toBe(true);
  });
});
