import type { AppInvocationRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppInvocationMessage from "./AppInvocationMessage.svelte";
import {
  APP_ROW_STORY_ME,
  APP_ROW_STORY_VIEWER,
  actionThinking,
  failedRunAgain,
  privateText,
  sharedThinking,
} from "./appRowStoryFixtures";
import { invokedBy } from "./invokedBy";

const interaction = vi.hoisted(() => ({ revealMessage: vi.fn() }));

vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  useChatInteraction: () => interaction,
}));

interface Callbacks {
  readonly onShare?: () => void;
  readonly onDismiss?: () => void;
  readonly onRunAgain?: () => void;
}

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (invocation: AppInvocationRow, callbacks: Callbacks = {}) => {
  const target = document.createElement("div");
  const line = invokedBy(
    {
      ...invocation,
      invokerMemberId: invocation.invokerMemberId ?? APP_ROW_STORY_VIEWER,
      invoker: invocation.invoker ?? APP_ROW_STORY_ME,
    },
    APP_ROW_STORY_VIEWER,
  );

  document.body.append(target);
  mounted.push(
    mount(AppInvocationMessage, { target, props: { invocation, invokedBy: line, ...callbacks } }),
  );
  flushSync();

  return target;
};

const buttonNamed = (target: HTMLElement, name: string) =>
  Array.from(target.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === name,
  );

afterEach(() => {
  mounted.splice(0).forEach((component) => {
    unmount(component);
  });
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("AppInvocationMessage", () => {
  it("shows another member's run as the app thinking, with no controls", () => {
    const target = render(sharedThinking);

    expect(target.querySelector("[data-app-thinking]")?.textContent).toContain(
      m.app_invocations_thinking({ app: "Acme Deploys" }),
    );
    expect(target.querySelector("[data-app-invoked-line]")?.textContent).toContain("Sam");
    expect(target.querySelectorAll("button")).toHaveLength(0);
  });

  it("offers Run again and Dismiss on a failure inside the row", () => {
    const onRunAgain = vi.fn();
    const onDismiss = vi.fn();
    const target = render(failedRunAgain, { onRunAgain, onDismiss });

    expect(target.querySelector('[data-app-invocation-notice="danger"]')?.textContent).toContain(
      "Production is frozen until 18:00.",
    );

    buttonNamed(target, m.app_invocations_run_again())?.click();
    buttonNamed(target, m.common_actions_dismiss())?.click();

    expect(onRunAgain).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("reads a private answer as a message with Share and the only-you footer", () => {
    const onShare = vi.fn();
    const onDismiss = vi.fn();
    const target = render(privateText, { onShare, onDismiss });
    const footer = target.querySelector("[data-app-private-footer]");

    expect(target.querySelector("[data-app-invocation-notice-card]")).toBeNull();
    expect(footer?.textContent).toContain(m.app_invocations_private_label());

    buttonNamed(target, m.app_invocations_share())?.click();
    footer?.querySelector("button")?.click();

    expect(onShare).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("jumps from a message action's line to its target", () => {
    const target = render(actionThinking);

    target.querySelector<HTMLButtonElement>("[data-app-invoked-jump]")?.click();

    expect(interaction.revealMessage).toHaveBeenCalledWith("message-checkout");
  });
});
