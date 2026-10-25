import type {
  CallDebriefTarget,
  CallSummary,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import type { ComponentProps } from "svelte";
import type { RecapCiteContext } from "./types";
import { callDebriefRef } from "@reintersect/calls";
import { Array, Order } from "effect";
import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import RecapSummary from "./RecapSummary.svelte";
import { recapCallFixture } from "./recapFixtures";
import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";

const lede = createRawSnippet<[RecapCiteContext]>((cite) => ({
  render: () => `<p>memory lede, ${cite().times.size} cited</p>`,
}));

const annotation = createRawSnippet<[CallDebriefTarget, RecapCiteContext]>((target) => ({
  render: () => `<p>note on ${callDebriefRef(target())}</p>`,
}));

const extraRows = createRawSnippet<[CallSummarySpineSectionKind]>((kind) => ({
  render: () => `<li>carried into ${kind()}</li>`,
}));

const renderSummary = (
  summary: CallSummary,
  slots: Partial<ComponentProps<typeof RecapSummary>> = {},
) =>
  render(RecapSummary, {
    props: {
      call: recapCallFixture({ summary }),
      summary,
      times: new Map([
        [4, 52_000],
        [6, 78_000],
      ]),
      onCite: () => undefined,
      ...slots,
    },
  }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

const count = (body: string, text: string) => body.split(text).length - 1;

describe("RecapSummary slots", () => {
  it("puts the lede after the headline and overview, before the sections", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide, { lede });

    expect(body.indexOf("memory lede")).toBeGreaterThan(body.indexOf("The team picked Thursday"));
    expect(body.indexOf("The team picked Thursday")).toBeGreaterThan(body.indexOf("<h2"));
    expect(body.indexOf("memory lede")).toBeLessThan(body.indexOf(">Agreed<"));
    expect(body).toContain("memory lede, 2 cited");
  });

  it("annotates each target once, in the spine when it is there and in the notes otherwise", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide, { annotation });

    expect(count(body, "note on t0.i0")).toBe(1);
    expect(count(body, "note on n1")).toBe(1);
    expect(count(body, "note on t1.i2")).toBe(1);
    expect(count(body, "note on t0.i2")).toBe(1);
    expect(body.indexOf("note on t0.i2")).toBeGreaterThan(body.indexOf(">Notes<"));
    expect(body.indexOf("note on t1.i2")).toBeLessThan(body.indexOf(">Notes<"));
  });

  it("ends a spine list with extra rows, opening a section the summary left empty", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.notesOnly, {
      extraRows,
      extraRowKinds: ["nextSteps"],
    });

    expect(body).toContain(">Next steps<");
    expect(body).toContain("<li>carried into nextSteps</li>");
    expect(body.indexOf("carried into")).toBeLessThan(body.indexOf(">Notes<"));
  });

  it("adds extra rows after an external call's grouped next steps", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.pitched, {
      extraRows,
      extraRowKinds: ["nextSteps"],
    });

    expect(body.indexOf("carried into nextSteps")).toBeGreaterThan(
      body.indexOf("Book a follow-up with their IT lead."),
    );
    expect(count(body, "carried into nextSteps")).toBe(1);
    expect(body).toContain("<li>carried into concerns</li>");
  });

  it("gives next steps extra rows only when extraRowKinds lists them", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.pitched, { extraRows });

    expect(body).not.toContain("carried into nextSteps");
    expect(body).toContain("<li>carried into concerns</li>");
  });

  it("ends the Agreed list with extra rows", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide, { extraRows });

    expect(body).toContain("<li>carried into agreed</li>");
    expect(body.indexOf("carried into agreed")).toBeGreaterThan(body.indexOf(">Agreed<"));
    expect(body.indexOf("carried into agreed")).toBeLessThan(body.indexOf(">Notes<"));
  });
});

describe("RecapSummary items", () => {
  it("shows each item once, in its top section, and leaves Notes the rest", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide);

    expect(count(body, "Launch the importer on Thursday.")).toBe(1);
    expect(count(body, "Does support need a heads-up")).toBe(1);
    expect(body.indexOf("Partners need the brief")).toBeGreaterThan(body.indexOf(">Notes<"));
  });

  it("tags notes by kind and never repeats the tag inside a kind's own section", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.mixed);

    expect(body).toContain(">Done<");
    expect(count(body, ">Blocked<")).toBe(1);
  });
});

describe("RecapSummary views", () => {
  it("offers All and a chip per kind in the fixed order, with All pressed", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.assess);
    const order = ["all", "next-steps", "to-confirm", "concerns", "open-questions", "figures"];
    const positions = Array.map(order, (view) => body.indexOf(`data-view="${view}"`));

    expect(Array.every(positions, (position) => position >= 0)).toBe(true);
    expect(positions).toEqual(Array.sort(positions, Order.number));
    expect(body).toMatch(/data-view="all" aria-pressed="true"/u);
    expect(body).not.toContain('data-view="quotes"');
  });

  it("shows only the picked kind, with each row's topic, and keeps the headline", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.pitched, { view: "concerns" });

    expect(body).toContain(RECAP_SUMMARY_FIXTURES.pitched.headline);
    expect(body).toContain("Pricing looked high for a 40-seat team.");
    expect(body).toContain("They need SSO before a wider rollout.");
    expect(count(body, ">The demo<")).toBe(2);
    expect(body).not.toContain(">Notes<");
    expect(body).not.toContain("Send pilot pricing for 40 seats.");
    expect(body).toMatch(/data-view="concerns" aria-pressed="true"/u);
  });

  it("keeps memory notes on the rows of a filtered view", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.pitched, { view: "concerns", annotation });

    expect(body).toContain("note on t0.i1");
    expect(body).toContain("note on t0.i2");
  });

  it("falls back to All when the picked kind has nothing in this call", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide, { view: "quotes" });

    expect(body).toContain(">Notes<");
    expect(body).toMatch(/data-view="all" aria-pressed="true"/u);
  });
});

describe("RecapSummary without a transcript", () => {
  it("renders no timestamps and no dangling separators when there is nothing to jump to", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.everything, { onCite: undefined });
    const filtered = renderSummary(RECAP_SUMMARY_FIXTURES.pitched, {
      onCite: undefined,
      view: "concerns",
    });

    for (const html of [body, filtered]) {
      expect(html).not.toContain("Jump to");
      expect(html).not.toMatch(/>·<\/span>\s*<\/div>/u);
    }
    expect(filtered).toMatch(/>The demo<\/span><\/span>\s*<span aria-hidden="true">·<\/span>/u);
    expect(filtered).toContain(">Addressed<");
  });
});

describe("RecapSummary time chips", () => {
  it("keeps the overview's last word and its chips in one unbreakable run", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide);

    expect(body).toMatch(
      /<span class="whitespace-nowrap">then\.<span data-recap-text-skip(?:="")?><span class="cites-inline[^"]*">(?:<button[^>]*>[^<]*<\/button>)+<\/span><\/span><\/span>/u,
    );
  });
});

describe("RecapSummary copy targets", () => {
  it("marks each summary unit with its target and each verbatim field for copying", () => {
    const body = renderSummary(RECAP_SUMMARY_FIXTURES.decide);

    expect(body).toMatch(/<p data-recap-target="overview" data-recap-text(?:="")? [^>]*>The team/u);
    expect(body).toMatch(
      /<li data-recap-target="next:0"[^>]*>\s*<p data-recap-text(?:="")? [^>]*>Add retry telemetry to the importer\.<\/p>/u,
    );
    expect(body).toMatch(
      /<li data-recap-target="item:0\.2"[^>]*>\s*<p [^>]*><span data-recap-text(?:="")?>Partners need the brief a day before launch\.<\/span> <span data-recap-text(?:="")?>Thursday only works if the brief lands on Wednesday\.<\/span><\/p>/u,
    );
    expect(body).toMatch(/<span data-recap-text(?:="")?>Priya sends it over by Friday\.<\/span>/u);
  });
});

describe("RecapSummary probable voices", () => {
  it("names a guessed voice as probably that person wherever the recap credits them", () => {
    const summary = RECAP_SUMMARY_FIXTURES.everything;
    const body = render(RecapSummary, {
      props: {
        call: recapCallFixture({ summary, probableRefs: ["n0", "t1.i4", "t1.i5"] }),
        summary,
        times: new Map(),
      },
    }).body.replaceAll(/<!--[\s\S]*?-->/gu, "");

    expect(body).toMatch(/text-muted-foreground">\s*Probably Priya Shah\s*<\/span>/u);
    expect(body).toContain("Probably answered by Priya Shah");
    expect(body).toMatch(/<span>Probably Priya Shah<\/span>/u);
    expect(body).toMatch(/text-foreground\/80">\s*Ada Lovelace \(you\)\s*<\/span>/u);
    expect(body).not.toContain("Probably Ada");
  });
});
