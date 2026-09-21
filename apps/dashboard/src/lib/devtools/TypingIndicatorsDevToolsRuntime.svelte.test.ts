import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";
import TypingIndicatorsDevToolsPlayground from "./TypingIndicatorsDevToolsPlayground.svelte";

afterEach(cleanup);

describe("typing dev-tools runtime", () => {
  it("keeps simulation and member loading alive while the panel is closed", async () => {
    const view = render(TypingIndicatorsDevToolsPlayground);
    await fireEvent.click(view.getByRole("button", { name: "2" }));

    await view.rerender({ panelOpen: false });
    expect(view.queryByText("People typing")).toBeNull();
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual(["alex", "jordan"]);

    await view.rerender({ state: "error" });
    expect(typingIndicatorDevTools.memberLoadState).toBe("error");
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual(["alex", "jordan"]);

    await view.rerender({ panelOpen: true, state: "populated" });
    expect(view.getByRole("button", { name: "2" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("clears the simulation on a workspace switch with the panel closed", async () => {
    const view = render(TypingIndicatorsDevToolsPlayground, { panelOpen: false });
    typingIndicatorDevTools.selectedMemberCount = 2;
    typingIndicatorDevTools.cycling = true;
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual(["alex", "jordan"]);

    await view.rerender({ workspaceKey: "other-workspace", state: "loading" });
    expect(typingIndicatorDevTools.forcedMemberIds).toEqual([]);
    expect(typingIndicatorDevTools.workspaceMembers).toEqual([]);
    expect(typingIndicatorDevTools.cycling).toBe(false);

    await view.rerender({ state: "populated", panelOpen: true });
    expect(view.getByRole("button", { name: "0" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("clears simulated activity when the app runtime unmounts", async () => {
    const view = render(TypingIndicatorsDevToolsPlayground, { panelOpen: false });
    typingIndicatorDevTools.selectedMemberCount = 2;
    typingIndicatorDevTools.cycling = true;

    await view.unmount();

    expect(typingIndicatorDevTools.forcedMemberIds).toEqual([]);
    expect(typingIndicatorDevTools.workspaceMembers).toEqual([]);
    expect(typingIndicatorDevTools.cycling).toBe(false);
  });
});
