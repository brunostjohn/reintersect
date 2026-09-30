import type { ComponentProps } from "svelte";
import type { CallContextTabArgs } from "$lib/components/calls/types";
import { createRawSnippet, flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ECHO_LIST } from "$lib/components/calls/echo/echoFixtures";
import { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
import { makeParticipants } from "$lib/components/calls/stories/fixtures";
import CallPanel from "./CallPanel.test.svelte";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/components", async () => ({
  Shortcut: (await import("$lib/components/Shortcut.svelte")).default,
}));
vi.mock("$lib/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/hooks")>()),
  useMemoryExtrasFeature: () => ({ current: true, resolved: true }),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

type PanelProps = ComponentProps<typeof CallPanel>;

const cleanups: Array<() => Promise<void>> = [];

const contextTab = createRawSnippet((args: () => CallContextTabArgs) => ({
  render: () =>
    `<p data-testid="context-args">${args().memberIds.length} ${args().echoes.length}</p>`,
}));

const render = (props: Partial<PanelProps> = {}) => {
  const room = new FakeCallRoom({
    participants: makeParticipants(3),
    echoes: ECHO_LIST,
    listener: "down",
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(CallPanel, {
    target,
    props: { viewer: "member", room, contextTab, ...props },
  });
  flushSync();

  cleanups.push(async () => {
    await unmount(component);
    target.remove();
  });

  const contextTrigger = [...target.querySelectorAll<HTMLElement>("[role='tab']")].find((node) =>
    node.textContent?.trim().startsWith("Context"),
  );

  return { target, contextTrigger };
};

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const tabNames = (target: HTMLElement) =>
  [...target.querySelectorAll<HTMLElement>("[role='tab']")].map((node) =>
    node.textContent?.replace(/[\s\d]+/gu, " ").trim(),
  );

describe("CallPanel", () => {
  it("gives members Chat, Context and People and no Conversation tab", () => {
    const { target } = render();

    expect(tabNames(target)).toEqual(["Chat", "Context", "People"]);
  });

  it("gives guests Chat and People", () => {
    const { target } = render({ viewer: "guest" });

    expect(tabNames(target)).toEqual(["Chat", "People"]);
  });

  it("counts unseen echoes on the Context tab", () => {
    const { contextTrigger } = render({ unseenEchoes: 2 });

    expect(contextTrigger?.textContent?.replace(/\s+/gu, " ").trim()).toBe("Context 2 new");
  });

  it("leaves the Context tab bare when nothing is unseen", () => {
    const { contextTrigger } = render({ unseenEchoes: 0 });

    expect(contextTrigger?.textContent?.trim()).toBe("Context");
  });

  it("hands the context tab the people here and the echoes", async () => {
    const { target } = render({ tab: "context" });

    await tick();

    expect(target.querySelector("[data-testid='context-args']")?.textContent).toBe(
      `3 ${ECHO_LIST.length}`,
    );
  });
});
