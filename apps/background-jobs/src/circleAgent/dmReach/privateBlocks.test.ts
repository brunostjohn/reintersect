import { describe, expect, it } from "@effect/vitest";
import { formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";
import { scanVisualTags } from "#circleAgent/visualReply/tags";
import { blockTagMarkdown } from "./privateBlocks.ts";

const ROOM = {
  roster: [{ memberId: "member_theo", name: "Theo" }],
  askerMemberId: "member_maya",
};

const translated = (markdown: string) =>
  blockTagMarkdown(Option.getOrThrow(Array.head(scanVisualTags(markdown))), ROOM);

const shown = (value: number, format?: "percent", signed = false) =>
  formatBlockNumber({ value, format, density: "full", signed, hydrated: false })
    .text.replace(/−/gu, "-")
    .replace(/\s+/gu, " ");

describe("blockTagMarkdown charts", () => {
  it("writes one series as the agent chat Chart with its points", () => {
    expect(
      translated(
        '<Chart type="line" title="Error rate" summary="Errors fell all week."><Series name="Errors"><Point label="Mon" value={12} /><Point label="Tue" value={7} /></Series></Chart>',
      ),
    ).toBe(
      [
        '<Chart kind="line" title="Error rate">',
        '<Point label="Mon" value={12} />',
        '<Point label="Tue" value={7} />',
        "</Chart>",
      ].join("\n"),
    );
  });

  it("draws a donut as a pie and percents as points out of a hundred", () => {
    expect(
      translated(
        '<Chart type="donut" title="Plans" format="percent" summary="Pro leads."><Series name="Share"><Point label="Pro" value={0.6} /><Point label="Free" value={0.4} /></Series></Chart>',
      ),
    ).toBe(
      [
        '<Chart kind="pie" title="Plans" unit="%">',
        '<Point label="Pro" value={60} />',
        '<Point label="Free" value={40} />',
        "</Chart>",
      ].join("\n"),
    );
  });

  it("turns several series into a titled table with the summary", () => {
    expect(
      translated(
        '<Chart type="bar" title="Deploys" summary="Web led the week."><Series name="Web"><Point label="Mon" value={3} /><Point label="Tue" value={5} /></Series><Series name="API"><Point label="Mon" value={1} /></Series></Chart>',
      ),
    ).toBe(
      [
        "**Deploys**",
        "",
        "Web led the week.",
        "",
        "|  | Web | API |",
        "| --- | --- | --- |",
        `| Mon | ${shown(3)} | ${shown(1)} |`,
        `| Tue | ${shown(5)} |  |`,
      ].join("\n"),
    );
  });

  it("tables a series with a negative value, which the agent chat Chart can't draw", () => {
    expect(
      translated(
        '<Chart type="line" title="Net change" summary="It dipped."><Series name="Seats"><Point label="Mon" value={-2} /></Series></Chart>',
      ),
    ).toContain(`| Mon | ${shown(-2)} |`);
  });
});

describe("blockTagMarkdown numbers and lists", () => {
  it("formats each Stat value and keeps its signed delta", () => {
    expect(
      translated(
        '<Stats summary="Billing is healthy."><Stat label="Error rate" value={0.42} format="percent" delta="-3%" /><Stat label="Deploys" value={9} delta="+3" /></Stats>',
      ),
    ).toBe(
      [
        "<Stats>",
        `<Stat label="Error rate" value="${shown(0.42, "percent")}" delta="-3%" />`,
        `<Stat label="Deploys" value="${shown(9)}" delta="${shown(3, undefined, true)}" />`,
        "</Stats>",
      ].join("\n"),
    );
  });

  it("writes Facts as a table under their summary", () => {
    expect(
      translated(
        '<Facts summary="Incident facts"><Fact label="Service">billing-api</Fact><Fact label="Errors">312</Fact></Facts>',
      ),
    ).toBe(
      ["Incident facts", "", "| Service | Errors |", "| --- | --- |", "| billing-api | 312 |"].join(
        "\n",
      ),
    );
  });

  it("writes Items as a list of links with their descriptions", () => {
    expect(
      translated(
        '<Items summary="Open threads"><Item href="https://linear.app/acme/issue/REI-1" description="Owner: Theo">Fix the export</Item><Item>Plain item</Item></Items>',
      ),
    ).toBe(
      [
        "Open threads",
        "",
        "- [Fix the export](https://linear.app/acme/issue/REI-1) · Owner: Theo",
        "- Plain item",
      ].join("\n"),
    );
  });
});

describe("blockTagMarkdown callouts and steps", () => {
  it("maps a critical tone to the danger Callout and names mentioned people", () => {
    expect(
      translated(
        '<Callout tone="critical" title="Rotate the key"><Mention type="person" id="member_theo" /> holds the old key.</Callout>',
      ),
    ).toBe(
      [
        '<Callout variant="danger" title="Rotate the key">',
        "Theo holds the old key.",
        "</Callout>",
      ].join("\n"),
    );
  });

  it("writes each Step as a titled agent chat Step and marks the done ones", () => {
    expect(
      translated(
        '<Steps summary="Rollout"><Step state="done">Draft the plan</Step><Step state="active">Ship it</Step></Steps>',
      ),
    ).toBe(
      [
        "<Steps>",
        '<Step title="Draft the plan (done)">',
        "</Step>",
        '<Step title="Ship it">',
        "</Step>",
        "</Steps>",
      ].join("\n"),
    );
  });

  it("falls back to the summary instead of dropping an empty block", () => {
    expect(translated('<Stats summary="Nothing moved this week."></Stats>')).toBe(
      "Nothing moved this week.",
    );
  });
});
