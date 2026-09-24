import type { ComponentProps } from "svelte";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import LinearEmojiRow from "./LinearEmojiRow.svelte";

const rowProps = (
  overrides: Partial<ComponentProps<typeof LinearEmojiRow>> = {},
): ComponentProps<typeof LinearEmojiRow> => ({
  status: "missing",
  provisionedBefore: false,
  provisioning: false,
  onprovision: () => undefined,
  ...overrides,
});

afterEach(cleanup);

describe("LinearEmojiRow", () => {
  it("shows the emoji preview and no action once it is in the workspace", () => {
    render(LinearEmojiRow, rowProps({ status: "present", provisionedBefore: true }));

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("presentation", { hidden: true }).getAttribute("src")).toBe(
      "/brand/reintersect-emoji.png",
    );
  });

  it("offers to add the emoji for a workspace that never had one", () => {
    render(LinearEmojiRow, rowProps());

    expect(screen.getByRole("button").textContent?.trim()).toBe("Add :reintersect: emoji");
  });

  it("offers to add it again once someone deleted it", () => {
    render(LinearEmojiRow, rowProps({ provisionedBefore: true }));

    expect(screen.getByRole("button").textContent?.trim()).toBe("Add it again");
  });

  it("disables the action while it is being added", () => {
    render(LinearEmojiRow, rowProps({ provisioning: true, provisionedBefore: true }));

    const action = screen.getByRole("button");

    expect(action.hasAttribute("disabled")).toBe(true);
    expect(action.textContent).toContain("Adding");
  });

  it("names the failed check without hiding the action", () => {
    render(LinearEmojiRow, rowProps({ status: "failed", provisionedBefore: true }));

    expect(screen.getByText("Couldn't check your Linear workspace just now.")).toBeTruthy();
    expect(screen.getByRole("button").textContent?.trim()).toBe("Add it again");
  });

  it("offers nothing while the check is still running", () => {
    render(LinearEmojiRow, rowProps({ status: "loading" }));

    expect(screen.queryByRole("button")).toBeNull();
  });
});
