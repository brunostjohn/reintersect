import type {
  StoryJsonValue,
  StoryMarkJson,
  StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { BOLD, paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Effect, HashMap } from "effect";
import { citedSources, footnotedMarkdown, footnoteStory } from "./footnotes";

interface SourceJson {
  readonly [key: string]: StoryJsonValue;
}

const reply = (ref: string): SourceJson => ({ kind: "reply", ref, quote: null });

const cite = (...sources: ReadonlyArray<SourceJson>): StoryMarkJson => ({
  type: "provenance",
  attrs: { sources },
});

const LINKS = HashMap.make(
  ["reply:r1", "https://app.test/r1"],
  ["reply:r2", "https://app.test/r2"],
);

const CHART = {
  kind: "bar",
  title: "Signups",
  series: [{ name: "Week", points: [{ label: "Mon", value: 3 }] }],
};

const render = (doc: StoryNodeJson, links: HashMap.HashMap<string, string>) =>
  Effect.gen(function* () {
    const sources = citedSources(doc);
    const footnoted = footnoteStory({ doc, sources, links });
    const markdown = yield* convertToMarkdown("story", footnoted.doc);

    return footnotedMarkdown(markdown, footnoted.footnotes);
  });

describe("story footnotes", () => {
  it.effect("numbers each cited source once, in reading order, and lists its link", () =>
    Effect.gen(function* () {
      const doc = storyDocJson(
        "Launch",
        paragraph(
          null,
          text("Launch is Friday.", cite(reply("r1"))),
          text(" Budget moved.", cite(reply("r2"))),
        ),
        paragraph(null, text("Still Friday.", cite(reply("r1")))),
      );

      expect(yield* render(doc, LINKS)).toBe(
        [
          "# Launch",
          "Launch is Friday.[1] Budget moved.[2]",
          "Still Friday.[1]",
          "Sources:\n[1] Reply: https://app.test/r1\n[2] Reply: https://app.test/r2",
        ].join("\n\n"),
      );
    }),
  );

  it.effect("drops a source without a link and keeps the numbers dense", () =>
    Effect.gen(function* () {
      const doc = storyDocJson(
        "Launch",
        paragraph(
          null,
          text("Launch is Friday.", cite(reply("hidden"))),
          text(" Budget moved.", cite(reply("r2"))),
        ),
      );

      expect(yield* render(doc, LINKS)).toBe(
        "# Launch\n\nLaunch is Friday. Budget moved.[1]\n\nSources:\n[1] Reply: https://app.test/r2",
      );
    }),
  );

  it.effect("puts one mark after adjacent runs that cite the same sources", () =>
    Effect.gen(function* () {
      const doc = storyDocJson(
        "Launch",
        paragraph(
          null,
          text("Launch on ", cite(reply("r1"))),
          text("Friday", BOLD, cite(reply("r1"))),
        ),
      );

      expect(yield* render(doc, LINKS)).toBe(
        "# Launch\n\nLaunch on **Friday**[1]\n\nSources:\n[1] Reply: https://app.test/r1",
      );
    }),
  );

  it.effect("marks a chart's sources after the chart", () =>
    Effect.gen(function* () {
      const doc = storyDocJson("Launch", {
        type: STORY_NODE.chart,
        attrs: { blockId: null, chart: CHART, sources: [reply("r2")] },
      });

      expect(yield* render(doc, LINKS)).toBe(
        '# Launch\n\n<StoryChart title="Signups" />\n\n[1]\n\nSources:\n[1] Reply: https://app.test/r2',
      );
    }),
  );

  it.effect("leaves bracketed numbers people typed escaped, not turned into citations", () =>
    Effect.gen(function* () {
      const doc = storyDocJson("Launch", paragraph(null, text("See [3] later.")));

      expect(yield* render(doc, LINKS)).toBe("# Launch\n\nSee \\[3\\] later.");
    }),
  );

  it("takes no sources from hidden anchors or agent prompts", () => {
    const doc = storyDocJson(
      "Launch",
      paragraph(null, {
        type: STORY_NODE.hiddenInline,
        attrs: { id: "abcdefghijklmnopqrstuv" },
        marks: [cite(reply("secret"))],
      }),
      {
        type: STORY_NODE.agentPrompt,
        attrs: { blockId: null, runId: null, askedByMemberId: null, state: "draft" },
        content: [text("Summarize", cite(reply("prompt")))],
      },
    );

    expect(citedSources(doc)).toEqual([]);
  });
});
