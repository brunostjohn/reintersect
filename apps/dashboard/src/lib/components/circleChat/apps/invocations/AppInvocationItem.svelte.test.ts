import type { AppInvocationActions, AppInvocationRow } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppInvocationItem from "./AppInvocationItem.svelte";
import {
  dangerNotice,
  privateAnswerWithNotice,
  runningCommand,
  successNotice,
} from "./invocationStoryFixtures";

const actions = {
  share: vi.fn(),
  isSharing: () => false,
  dismiss: vi.fn(),
  runAgain: vi.fn(),
} satisfies AppInvocationActions;

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (invocation: AppInvocationRow) => {
  const target = document.createElement("div");

  document.body.append(target);
  mounted.push(mount(AppInvocationItem, { target, props: { invocation, actions } }));
  flushSync();

  return target;
};

afterEach(() => {
  mounted.splice(0).forEach((component) => {
    unmount(component);
  });
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("AppInvocationItem", () => {
  it("shows the compact notice card with the tone and dismisses it", () => {
    const target = render(successNotice);
    const card = target.querySelector(`[data-app-invocation-notice-card="${successNotice.id}"]`);
    const dismiss = card?.querySelector("button");

    expect(
      card
        ?.querySelector("[data-app-invocation-notice]")
        ?.getAttribute("data-app-invocation-notice"),
    ).toBe("success");
    expect(card?.textContent).toContain("Deployed api 4211 to production.");
    expect(dismiss?.textContent?.trim()).toBe("Dismiss");

    dismiss?.click();

    expect(actions.dismiss).toHaveBeenCalledWith(successNotice.id);
    expect(actions.share).not.toHaveBeenCalled();
  });

  it("keeps a danger tone on the notice card", () => {
    const target = render(dangerNotice);

    expect(target.querySelector('[data-app-invocation-notice="danger"]')).not.toBeNull();
  });

  it("puts a private answer's notice inside the private card", () => {
    const target = render(privateAnswerWithNotice);
    const card = target.querySelector(`[data-app-private-answer="${privateAnswerWithNotice.id}"]`);

    expect(card?.querySelector('[data-app-invocation-notice="warning"]')?.textContent).toContain(
      "Staging is two deploys behind production.",
    );
    expect(target.querySelector("[data-app-invocation-notice-card]")).toBeNull();
  });

  it("shows the line while the app works", () => {
    const target = render(runningCommand);

    expect(
      target.querySelector(`[data-app-invocation-line="${runningCommand.id}"]`),
    ).not.toBeNull();
  });
});
