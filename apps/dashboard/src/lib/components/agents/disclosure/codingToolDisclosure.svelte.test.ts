import type { CodingToolPart } from "$lib/components/agents/parts/codingActivity";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CodingToolDisclosureHost from "./CodingToolDisclosureHost.test.svelte";

const pullRequest = {
  type: "tool-SubmitDraftPullRequest",
  state: "output-available",
  toolCallId: "pr",
  output: {
    repository: "reintersect/app",
    number: 42,
    title: "Add coding tools",
    url: "https://github.com/reintersect/app/pull/42",
    draft: true,
    branch: "reintersect/add-coding-tools",
  },
} satisfies CodingToolPart;

const trigger = () =>
  screen.getByRole("button", { name: "Opened draft pull request #42: Add coding tools" });

const expanded = () => trigger().getAttribute("aria-expanded");

afterEach(() => cleanup());

describe("CodingToolActivity disclosure", () => {
  it("opens a pull request by default while no choice is stored", () => {
    render(CodingToolDisclosureHost, { conversationId: "coding-default", part: pullRequest });

    expect(expanded()).toBe("true");
  });

  it("keeps an explicit close across unmount and remount", async () => {
    const view = render(CodingToolDisclosureHost, {
      conversationId: "coding-closed",
      part: pullRequest,
    });

    await fireEvent.click(trigger());

    expect(expanded()).toBe("false");

    await view.rerender({ visible: false });
    await view.rerender({ visible: true });

    expect(expanded()).toBe("false");
  });

  it("keeps the default for the same step in another conversation", async () => {
    const first = render(CodingToolDisclosureHost, {
      conversationId: "coding-origin",
      part: pullRequest,
    });

    await fireEvent.click(trigger());
    first.unmount();
    render(CodingToolDisclosureHost, { conversationId: "coding-elsewhere", part: pullRequest });

    expect(expanded()).toBe("true");
  });
});
