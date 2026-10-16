// @vitest-environment jsdom

import type { DispatchOutcome, IntegrationBlockActionsAdapter } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "#svelte/nodes/blockUi/interactive/BlockUiInteractiveHarness.test.svelte";
import { actions, block, button } from "#svelte/nodes/blockUi/interactive/stories/storyTrees.ts";

const DEPLOY = block(
  "Deploy",
  actions(button({ buttonType: "action", label: "Open run", action: { ref: "a0" } })),
);

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(() => {
  for (const component of mounted.splice(0)) unmount(component);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const dispatchWith = async (outcome: DispatchOutcome) => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const dispatch = vi.fn<IntegrationBlockActionsAdapter["dispatch"]>(() =>
    Promise.resolve(outcome),
  );
  const adapter: IntegrationBlockActionsAdapter = {
    dispatch,
    setViewerValue: () => undefined,
    reopen: () => undefined,
    searchOptions: () => Promise.resolve({ status: "completed", options: [] }),
  };

  mounted.push(
    mount(Harness, { target: document.body, props: { tree: DEPLOY, actions: adapter } }),
  );
  flushSync();
  [...document.querySelectorAll("button")]
    .find((element) => element.textContent?.includes("Open run"))
    ?.click();
  await vi.waitFor(() => expect(dispatch).toHaveBeenCalledOnce());
  await new Promise((resolve) => setTimeout(resolve, 0));

  return open;
};

describe("integration block dispatch", () => {
  it("opens an https URL the app asks for in a new tab", async () => {
    const open = await dispatchWith({
      status: "completed",
      openUrl: "https://ci.example.com/runs/42",
    });

    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(
      "https://ci.example.com/runs/42",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("keeps the requested URL as a link in case the browser blocked the new tab", async () => {
    await dispatchWith({ status: "completed", openUrl: "https://ci.example.com/runs/42" });

    const link = document.querySelector<HTMLAnchorElement>(
      'a[href="https://ci.example.com/runs/42"]',
    );

    expect(link?.textContent?.trim()).toBe("Open ci.example.com");
    expect(link?.target).toBe("_blank");
    expect(link?.rel).toBe("noopener noreferrer");
  });

  it.each([
    { status: "completed", openUrl: "http://ci.example.com/runs/42" },
    { status: "completed", openUrl: "javascript:alert(1)" },
    { status: "completed" },
    { status: "failed", reason: "failed" },
  ] satisfies ReadonlyArray<DispatchOutcome>)("opens nothing for %o", async (outcome) => {
    expect(await dispatchWith(outcome)).not.toHaveBeenCalled();
    expect(document.querySelector("a[href]")).toBeNull();
  });
});
