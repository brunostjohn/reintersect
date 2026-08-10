// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotificationsDevToolsPanel from "$lib/devtools/NotificationsDevToolsPanel.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "current-organization" }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    current: [
      { id: "current-organization", name: "Current workspace" },
      { id: "other-organization", name: "Other workspace" },
    ],
  }),
}));

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));

afterEach(cleanup);

describe("NotificationsDevToolsPanel", () => {
  it("defaults to another workspace and allows selecting the current workspace", async () => {
    render(NotificationsDevToolsPanel);

    const workspace = screen.getByLabelText("Workspace") as HTMLSelectElement;
    expect(workspace.value).toBe("other-organization");
    expect(Array.from(workspace.options, ({ value }) => value)).toEqual([
      "current-organization",
      "other-organization",
    ]);

    await fireEvent.change(workspace, { target: { value: "current-organization" } });

    expect(workspace.value).toBe("current-organization");
  });
});
