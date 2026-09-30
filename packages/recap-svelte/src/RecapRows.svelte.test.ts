import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it } from "vitest";
import RecapRowsPlayground from "./RecapRowsPlayground.svelte";
import RecapTranscriptRow from "./RecapTranscriptRow.svelte";
import { RECAP_PEOPLE, recapTranscriptFixture } from "./recapFixtures";

afterEach(() => {
  cleanup();
});

it("shows read-only chat reactions and no quoting surface", () => {
  const { container } = render(RecapRowsPlayground);

  expect(container.textContent).toContain("👍");
  expect(container.textContent).toContain("📌");
  expect(container.textContent).toContain("👀");
  expect(container.querySelector("[data-anchor-kind]")).toBeNull();
});

it("names the speaker only where a turn starts", () => {
  const { container } = render(RecapRowsPlayground);

  const transcript = container.querySelector('[data-recap-scroller="transcript"]');

  expect(transcript?.querySelectorAll("[data-seg]")).toHaveLength(8);
  expect(transcript?.querySelectorAll("[data-turn]")).toHaveLength(7);
});

it("rings the highlighted line and paints nothing behind its text", () => {
  render(RecapRowsPlayground, { highlightSeq: 4 });

  const line = screen.getByText("Then let's say Thursday, and we roll out to ten percent first.");

  expect(
    line.closest("[data-navigation-target]")?.querySelector("[data-permalink-ring]"),
  ).not.toBeNull();
  expect(line.classList).not.toContain("bg-muted");
});

it("rings a highlighted chat message and paints nothing behind its body", () => {
  const { container } = render(RecapRowsPlayground, {
    highlightSeq: -1,
    highlightMessage: "chat-2",
  });

  const message = container.querySelector('[data-recap-message="chat-2"]');

  expect(message?.hasAttribute("data-navigation-target")).toBe(true);
  expect(message?.querySelector("[class*='bg-muted']")).toBeNull();
});

const [firstLine, secondLine] = recapTranscriptFixture.segments;

const renderLine = (previous: typeof firstLine | null | undefined) => {
  if (secondLine === undefined) throw new Error("The fixture has a second line");

  return render(RecapTranscriptRow, { segment: secondLine, previous, person: RECAP_PEOPLE[0] });
};

it("gives a line at a proven list start the full speaker header", () => {
  const { container } = renderLine(undefined);

  expect(container.querySelector("[data-turn]")).not.toBeNull();
  expect(container.textContent).toContain("Ada Lovelace");
  expect(container.textContent).toContain("0:10");
});

it("renders a line whose neighbour isn't loaded as a continuation", () => {
  const { container } = renderLine(null);

  expect(container.querySelector("[data-turn]")).toBeNull();
  expect(container.textContent).not.toContain("Ada Lovelace");
});

it("continues a turn under a loaded neighbour from the same speaker", () => {
  const { container } = renderLine(firstLine);

  expect(container.querySelector("[data-turn]")).toBeNull();
});

it("starts a turn under a loaded neighbour from another speaker", () => {
  const [, , other] = recapTranscriptFixture.segments;

  const { container } = renderLine(other);

  expect(container.querySelector("[data-turn]")).not.toBeNull();
});

it("shows chat times at once outside the guest view", () => {
  const { container } = render(RecapRowsPlayground);

  const times = Array.from(container.querySelectorAll("time"), (time) => time.textContent?.trim());

  expect(times.length).toBeGreaterThan(0);
  expect(times.every((text) => text !== undefined && text.length > 0)).toBe(true);
});
