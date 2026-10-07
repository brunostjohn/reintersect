// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { editDrafts } from "$lib/stores/editDrafts.svelte";
import PollEditStoryFrame from "./PollEditStoryFrame.svelte";

const mocks = vi.hoisted(() => ({ toastError: vi.fn(), provideRosterMentions: vi.fn() }));
vi.mock("svelte-sonner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte-sonner")>()),
  toast: { error: mocks.toastError },
}));
vi.mock("$lib/utils", () => ({ dev: false }));
vi.mock("$lib/mentions/rosterMentionScope.svelte", () => ({
  provideRosterMentions: mocks.provideRosterMentions,
}));
vi.mock("@reintersect/tiptap-svelte", () => ({
  Tiptap: () => undefined,
  createTiptap: (config: { content: JSONContent }) => ({
    getJSON: () => config.content,
    focus: () => undefined,
    scrollTarget: () => undefined,
    editor: { commands: { attachFile: () => undefined } },
  }),
  getContentStatus: () => ({ ready: true }),
  trimJsonContent: (content: JSONContent) => content,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

for (const kind of ["post", "reply"] as const) {
  describe(`${kind} poll edit`, () => {
    it("offers the roster of the circle the edited text belongs to", () => {
      render(PollEditStoryFrame, { kind, scenario: "loading" });

      const [teamId] = mocks.provideRosterMentions.mock.calls.at(-1) ?? [];

      expect(teamId?.()).toBe("team-poll-story");
    });

    it("preserves ordinary saves before a poll query completes", async () => {
      const confirm = vi.spyOn(editDrafts, "confirm");
      render(PollEditStoryFrame, { kind, scenario: "loading" });
      await fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(confirm).toHaveBeenCalled());
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });
}

describe("post poll edit", () => {
  it("settles on the client and still reports a save the server rejects", async () => {
    const confirm = vi.spyOn(editDrafts, "confirm");
    render(PollEditStoryFrame, { kind: "post", scenario: "error" });
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Remove polls and save" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledOnce());
  });

  it("closes without waiting for the server to settle the save", async () => {
    const confirm = vi.spyOn(editDrafts, "confirm");
    render(PollEditStoryFrame, { kind: "post", scenario: "saving" });
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Remove polls and save" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});

describe("reply poll edit", () => {
  it("keeps the draft when Zero resolves an authoritative save with an error", async () => {
    const confirm = vi.spyOn(editDrafts, "confirm");
    render(PollEditStoryFrame, { kind: "reply", scenario: "error" });
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Remove polls and save" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledOnce());
    expect(confirm).not.toHaveBeenCalled();
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });

  it("prevents editing during authoritative save and retains its draft", async () => {
    const confirm = vi.spyOn(editDrafts, "confirm");
    const view = render(PollEditStoryFrame, { kind: "reply", scenario: "saving" });
    await fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Remove polls and save" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    expect([...view.container.querySelectorAll("div")].some((element) => element.inert)).toBe(true);
    expect((view.container.querySelector("button:disabled") as HTMLButtonElement)?.disabled).toBe(
      true,
    );
    expect(confirm).not.toHaveBeenCalled();
  });
});
