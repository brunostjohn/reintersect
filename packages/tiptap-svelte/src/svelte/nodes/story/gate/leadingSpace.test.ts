// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { markLeadingSpace, STORY_GATE_LEAD_ATTRIBUTE } from "./leadingSpace.ts";

const cleanups: Array<() => void> = [];

const run = (html: string) => {
  const element = document.createElement("span");

  element.innerHTML = html;
  document.body.append(element);

  const cleanup = markLeadingSpace(element);

  if (cleanup) cleanups.push(cleanup);

  return element;
};

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
});

describe("markLeadingSpace", () => {
  it("flags a run whose text opens with a space", () => {
    expect(run(" The founder rate holds.").hasAttribute(STORY_GATE_LEAD_ATTRIBUTE)).toBe(true);
  });

  it("leaves a run that opens with a word alone", () => {
    expect(run("The founder rate holds.").hasAttribute(STORY_GATE_LEAD_ATTRIBUTE)).toBe(false);
  });

  it("reads past the lock, carets and empty text to the first real character", () => {
    const element = run(
      '<span data-story-gate-lock data-anchor-skip="">x</span><span data-rei-copy-ignore>Ada</span><span></span><span> The</span>',
    );

    expect(element.hasAttribute(STORY_GATE_LEAD_ATTRIBUTE)).toBe(true);
  });

  it("follows edits to the run", async () => {
    const element = run(" The founder rate holds.");
    const text = element.firstChild;

    if (text) text.nodeValue = "The founder rate holds.";
    await nextTask();

    expect(element.hasAttribute(STORY_GATE_LEAD_ATTRIBUTE)).toBe(false);
  });
});
