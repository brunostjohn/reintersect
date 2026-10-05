import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { PartByType } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { multiChoiceFixture, previewOf } from "./chainPreviewFixtures";
import MultiChoicePartHarness from "./MultiChoicePartHarness.test.svelte";

afterEach(() => cleanup());

const ANSWERED = multiChoiceFixture("output-available");
const ANSWERED_PREVIEW = previewOf(ANSWERED, 4);
const ANSWERED_DETAIL = ANSWERED as unknown as TranscriptPart;

const THEMED_SURFACES = {
  title: "Which surfaces should follow the new theme?",
  multiSelect: true,
  replies: [
    { reply: "Terminal", replySubtitle: "Command output.", recommended: true },
    { reply: "Diff viewer", replySubtitle: "Changed files." },
    { reply: "Browser", replySubtitle: "The preview pane." },
  ],
};

const multiSelectFixture = (state: "input-available" | "output-available") =>
  ({
    type: "tool-multiChoice",
    toolCallId: "choice-2",
    state,
    input: { questions: [THEMED_SURFACES] },
    ...(state === "output-available" && {
      output: {
        answers: [
          {
            question: THEMED_SURFACES.title,
            selected: "replies",
            replies: ["Terminal", "Browser"],
          },
        ],
      },
    }),
  }) as unknown as PartByType<"tool-multiChoice">;

const trigger = () => screen.getByRole("button", { name: "Asked 3 questions." });

const expanded = () => trigger().getAttribute("aria-expanded");

describe("MultiChoicePart", () => {
  it("renders answers while nested questions and choices are incomplete", async () => {
    const part: PartByType<"tool-multiChoice"> = {
      type: "tool-multiChoice",
      state: "output-available",
      toolCallId: "choice-partial",
      input: {
        questions: [
          undefined,
          {
            title: "Which surface?",
            replies: [undefined, { reply: "Terminal", recommended: true }],
          },
        ],
      },
      output: {
        answers: [
          undefined,
          { question: "Which surface?", selected: "replies", replies: [undefined, "Terminal"] },
        ],
      },
    };

    render(MultiChoicePartHarness, { part, scoped: false });
    await fireEvent.click(screen.getByRole("button", { name: "Asked questions." }));

    expect(screen.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual([
      "Terminal (Recommended)",
    ]);
  });

  it("keeps a pending preview's questions whole for the question card", () => {
    const pending = multiChoiceFixture("input-available");

    expect(previewOf(pending).input).toStrictEqual(pending.input);

    render(MultiChoicePartHarness, { part: previewOf(pending) });

    expect(screen.getByText("Asking questions…")).not.toBeNull();
  });

  it("keeps a pending multi-select question whole, multiSelect included, for the question card", () => {
    const pending = multiSelectFixture("input-available");

    expect(previewOf(pending).input).toStrictEqual(pending.input);

    render(MultiChoicePartHarness, { part: previewOf(pending) });

    expect(screen.getByText("Asking question…")).not.toBeNull();
  });

  it("lists every chosen reply of a multi-select answer once the detail loads", async () => {
    const answered = multiSelectFixture("output-available");
    const view = render(MultiChoicePartHarness, {
      part: previewOf(answered, 4),
      detail: "loading",
    });

    await fireEvent.click(screen.getByRole("button", { name: "Asked 1 question." }));
    await view.rerender({ detail: answered as unknown as TranscriptPart });

    expect(screen.getByText(THEMED_SURFACES.title)).not.toBeNull();
    expect(screen.getAllByRole("listitem").map(({ textContent }) => textContent)).toStrictEqual([
      "Terminal (Recommended)",
      "Browser",
    ]);
  });

  it("labels an answered preview with the same question count as the full part", () => {
    const full = render(MultiChoicePartHarness, { part: ANSWERED, scoped: false });
    const fullText = full.container.textContent;

    full.unmount();
    const preview = render(MultiChoicePartHarness, { part: ANSWERED_PREVIEW });

    expect(preview.container.textContent).toBe(fullText);
    expect(expanded()).toBe("false");
  });

  it("holds the collapsed line until the answers load, then opens them from the detail", async () => {
    const view = render(MultiChoicePartHarness, { part: ANSWERED_PREVIEW, detail: "loading" });

    await fireEvent.click(trigger());

    expect(expanded()).toBe("false");
    expect(view.container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.queryByText("Since Monday")).toBeNull();

    await view.rerender({ detail: ANSWERED_DETAIL });

    expect(expanded()).toBe("true");
    expect(view.container.querySelector("[aria-busy='true']")).toBeNull();
    expect(screen.getByText("Support (Recommended)")).not.toBeNull();
    expect(screen.getByText("Since Monday")).not.toBeNull();
    expect(screen.getByText("Skipped")).not.toBeNull();
  });

  it("stays collapsed and says so when the detail fails to load", async () => {
    render(MultiChoicePartHarness, { part: ANSWERED_PREVIEW, detail: "error" });

    expect(screen.getByRole("status").textContent?.trim()).toBe("");

    await fireEvent.click(trigger());

    expect(expanded()).toBe("false");
    expect(screen.queryByText("Since Monday")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Couldn't load the details.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("cancels the open with a second click while the answers load", async () => {
    const view = render(MultiChoicePartHarness, { part: ANSWERED_PREVIEW, detail: "loading" });

    await fireEvent.click(trigger());
    await fireEvent.click(trigger());

    expect(view.container.querySelector("[aria-busy='true']")).toBeNull();

    await view.rerender({ detail: ANSWERED_DETAIL });

    expect(expanded()).toBe("false");
  });

  it("closes a failed step on the next click and opens it on the one after", async () => {
    const view = render(MultiChoicePartHarness, { part: ANSWERED_PREVIEW, detail: "error" });

    await fireEvent.click(trigger());
    await fireEvent.click(trigger());
    await view.rerender({ detail: ANSWERED_DETAIL });

    expect(expanded()).toBe("false");

    await fireEvent.click(trigger());

    expect(expanded()).toBe("true");
  });

  it("opens its own full part without a detail scope", async () => {
    render(MultiChoicePartHarness, { part: ANSWERED, scoped: false });

    await fireEvent.click(trigger());

    expect(expanded()).toBe("true");
    expect(screen.getByText("Support (Recommended)")).not.toBeNull();
    expect(screen.getByText("Which inbox should I triage first?")).not.toBeNull();
  });
});
