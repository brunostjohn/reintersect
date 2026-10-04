// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import { ExternalReferenceRateLimited } from "@reintersect/effect/schema";
import { type ComponentProps, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChipHarness from "./ChipHarness.test.svelte";
import {
  connectorRecordOf,
  placeholderRecordOf,
  WEB_DETAILS_HERO,
} from "./connectorRecordFixtures";
import Harness from "./Harness.test.svelte";
import { LINEAR_STORY_PROJECT } from "./referenceStoryFixtures";
import StoreHarness from "./StoreHarness.test.svelte";
import { REFERENCE_CHIP_COMPACT_CLASS, REFERENCE_PILL_CLASS } from "./visual";

const device = vi.hoisted(() => ({ phone: false }));

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return referenceUiStub(() => device.phone);
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  device.phone = false;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const issue: ExternalReferenceDetails = {
  provider: "linear",
  identifier: "REI-123",
  url: "https://linear.app/example/issue/REI-123",
  title: "Current issue title",
  description: "<script>unsafe()</script>",
  status: "In Progress",
  assignee: "Demo Person",
  priority: "High",
  project: "Demo project",
  statusType: "started",
  statusColor: "#f2994a",
  priorityValue: 2,
  teamName: "Reintersect",
  updatedAt: "2026-09-10T17:00:00.000Z",
};

let workspaces = 0;

const nextWorkspace = () => {
  workspaces += 1;

  return `workspace-${workspaces}`;
};

const createAdapter = (settingsHref: string | null = "/settings/workspace/integrations") => {
  const resolve = vi.fn<ExternalReferenceAdapter["resolve"]>(async () => issue);
  const adapter: ExternalReferenceAdapter = {
    resolve,
    settingsHref: () => settingsHref ?? undefined,
    accountSettingsHref: () => "/settings/agents/connectors",
    scopeKey: () => "workspace-1",
  };

  return { adapter, resolve };
};

const focusChip = () => {
  document.querySelector("a")?.dispatchEvent(new FocusEvent("focus"));
  flushSync();
};

const blurChip = async () => {
  document.querySelector("a")?.dispatchEvent(new FocusEvent("blur"));
  flushSync();
  await vi.waitFor(() =>
    expect(document.querySelector("a")?.getAttribute("aria-expanded")).toBe("false"),
  );
};

describe("reference chip", () => {
  it("preserves chip geometry across the interaction gate and only then asks for a record", async () => {
    const { adapter, resolve } = createAdapter();
    const component = mount(Harness, {
      target: document.body,
      props: { adapter, orgId: nextWorkspace() },
    });
    mounted.push(component);
    flushSync();

    const staticChip = document.querySelector("a");
    const originalClass = staticChip?.className;
    const originalBoxes = Array.from(
      staticChip?.children ?? [],
      (child) => `${child.tagName}.${child.className}`,
    );
    expect(resolve).not.toHaveBeenCalled();
    expect(staticChip?.getAttribute("data-type")).toBe("externalReference");
    expect(staticChip?.textContent?.trim()).toBe("Demo issue");
    expect(staticChip?.getAttribute("aria-label")).toBe("Linear issue: REI-123, Demo issue");

    component.activate();
    flushSync();

    expect(document.querySelector("a")?.className).toBe(originalClass);
    expect(
      Array.from(
        document.querySelector("a")?.children ?? [],
        (child) => `${child.tagName}.${child.className}`,
      ),
    ).toEqual(originalBoxes);
    expect(document.querySelector("a")?.getAttribute("aria-busy")).toBe("true");
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(document.querySelector("a")?.getAttribute("aria-busy")).toBeNull(),
    );
  });

  it("shows the synchronised record without asking the adapter for anything", async () => {
    const { adapter, resolve } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue),
          interactive: true,
        },
      }),
    );
    flushSync();

    const chip = document.querySelector("a");
    expect(chip?.textContent?.trim()).toBe("Current issue title");
    expect(chip?.getAttribute("aria-label")).toBe("Linear issue: REI-123, Current issue title");

    focusChip();
    await vi.waitFor(() => expect(document.body.textContent).toContain("In Progress"));
    expect(document.body.textContent).toContain("Reintersect");
    expect(document.body.textContent).not.toContain("unsafe()");
    expect(document.querySelector("script")).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it("tells the adapter once per opening that a ready chip preview opened", () => {
    const { adapter } = createAdapter();
    const onReferencePreviewOpened = vi.fn();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: { ...adapter, onReferencePreviewOpened },
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue),
          interactive: true,
        },
      }),
    );
    flushSync();

    focusChip();
    focusChip();
    expect(onReferencePreviewOpened).toHaveBeenCalledTimes(1);
    expect(onReferencePreviewOpened).toHaveBeenCalledWith({ provider: "linear", surface: "chip" });
  });

  it("asks for a missing record once for every chip that wants it", async () => {
    const orgId = nextWorkspace();
    const { adapter, resolve } = createAdapter();
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, orgId, interactive: true } }),
      mount(Harness, { target: document.body, props: { adapter, orgId, interactive: true } }),
    );
    flushSync();

    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    expect(resolve).toHaveBeenCalledWith({
      provider: "linear",
      identifier: "REI-123",
      url: "https://linear.app/example/issue/REI-123",
    });
    await vi.waitFor(() =>
      expect(document.querySelectorAll("a")[0]?.textContent?.trim()).toBe("Current issue title"),
    );
  });

  it("says a placeholder chip is fetching and keeps the title the node already carries", async () => {
    const { adapter, resolve } = createAdapter();
    const pending = Promise.withResolvers<ExternalReferenceDetails>();
    resolve.mockReturnValue(pending.promise);
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: placeholderRecordOf(issue),
          interactive: true,
        },
      }),
    );
    flushSync();

    const chip = document.querySelector("a");
    expect(chip?.textContent?.trim()).toBe("Demo issue");
    expect(chip?.getAttribute("aria-busy")).toBe("true");
    focusChip();
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    expect(document.body.textContent).toContain("Fetching from Linear");
    expect(document.body.textContent).not.toContain("We don’t have the details");
    expect(
      document.querySelector('a[href="https://linear.app/example/issue/REI-123"]'),
    ).not.toBeNull();

    pending.resolve(issue);
    await vi.waitFor(() => expect(document.body.textContent).toContain("In Progress"));
    expect(document.querySelector("a")?.getAttribute("aria-busy")).toBeNull();
  });

  it("keeps the completed miss copy for a placeholder no adapter can resolve", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: { orgId: nextWorkspace(), row: placeholderRecordOf(issue), interactive: true },
      }),
    );
    flushSync();
    focusChip();

    expect(document.querySelector("a")?.getAttribute("aria-busy")).toBeNull();
    expect(document.body.textContent).toContain("We don’t have the details for this issue yet.");
  });

  it("strikes a removed record through and says so on the card", async () => {
    const { adapter, resolve } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue, { goneAt: Date.now() }),
          interactive: true,
        },
      }),
    );
    flushSync();

    const chip = document.querySelector("a");
    expect(chip?.textContent).toContain("Removed");
    expect(chip?.querySelector(".line-through")?.textContent).toBe("Current issue title");

    focusChip();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Issue removed"));
    expect(document.body.textContent).toContain("no longer available in Linear");
    expect(document.querySelectorAll("button")).toHaveLength(0);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("gives every pill the chip's own type scale so it centres at any body size", () => {
    const { adapter } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(LINEAR_STORY_PROJECT),
          interactive: true,
          identifier: "mobile-reliability-9f2a1c",
          url: LINEAR_STORY_PROJECT.url,
          title: LINEAR_STORY_PROJECT.name,
        },
      }),
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue, { goneAt: Date.now() }),
          interactive: true,
        },
      }),
    );
    flushSync();

    const pills = Array.from(document.querySelectorAll("a"), (chip) => chip.lastElementChild);

    expect(pills.map((pill) => pill?.textContent)).toEqual(["started", "Removed"]);
    expect(pills.map((pill) => pill?.className)).toEqual([
      REFERENCE_PILL_CLASS,
      REFERENCE_PILL_CLASS,
    ]);
    expect(REFERENCE_PILL_CLASS).toContain("text-[0.75em]");
    expect(REFERENCE_PILL_CLASS).toContain("leading-[1.35]");
    expect(REFERENCE_PILL_CLASS).not.toMatch(/text-\[[\d.]+rem\]|leading-\d/);
  });

  it("waits for the rate-limit deadline without retrying on its own", async () => {
    const { adapter, resolve } = createAdapter();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    resolve.mockRejectedValue(
      new ExternalReferenceRateLimited({
        message: "private upstream failure",
        retryAt: Date.now() + 3000,
      }),
    );
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: { adapter, orgId: nextWorkspace(), interactive: true },
      }),
    );
    flushSync();
    const timers = vi.getTimerCount();
    focusChip();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Try again in 3 seconds"));
    expect(document.body.textContent).toContain("Linear request limit reached");
    expect(document.body.textContent).not.toContain("private upstream failure");
    expect(document.querySelectorAll("button")).toHaveLength(1);
    const retry = document.querySelector<HTMLButtonElement>("button");
    expect(retry?.disabled).toBe(true);
    retry?.click();
    expect(resolve).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    flushSync();
    expect(document.body.textContent).toContain("Try again in 2 seconds");
    await vi.advanceTimersByTimeAsync(2000);
    flushSync();
    expect(document.body.textContent).toContain("You can try again now");
    expect(retry?.disabled).toBe(false);
    expect(resolve).toHaveBeenCalledTimes(1);

    resolve.mockResolvedValue(issue);
    retry?.click();
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(2));
    expect(vi.getTimerCount()).toBe(timers);
  });

  it("cleans up a running rate-limit countdown when the preview closes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, resolve } = createAdapter();
    resolve.mockRejectedValue(
      new ExternalReferenceRateLimited({ message: "Rate limited", retryAt: Date.now() + 60_000 }),
    );
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: { adapter, orgId: nextWorkspace(), interactive: true },
      }),
    );
    flushSync();
    const timers = vi.getTimerCount();
    focusChip();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Try again in 60 seconds"));
    expect(vi.getTimerCount()).toBe(timers + 1);
    await blurChip();
    expect(vi.getTimerCount()).toBe(timers);
  });

  it.each([
    ["ExternalReferenceDisconnected", "Connect or reconnect Linear", 0],
    ["ExternalReferenceNotFound", "isn’t available through this workspace", 0],
    ["ExternalReferenceWorkspaceMismatch", "isn’t available through this workspace", 0],
    ["ExternalReferenceUnavailable", "Issue details couldn’t be loaded", 1],
  ])(
    "renders a safe state for %s without exposing raw failures",
    async (_tag, message, buttons) => {
      const { adapter, resolve } = createAdapter();
      resolve.mockRejectedValue(Object.assign(new Error("sensitive upstream error"), { _tag }));
      mounted.push(
        mount(Harness, {
          target: document.body,
          props: { adapter, orgId: nextWorkspace(), interactive: true },
        }),
      );
      flushSync();
      focusChip();

      await vi.waitFor(() => expect(document.body.textContent).toContain(message));
      expect(document.body.textContent).not.toContain("sensitive upstream error");
      expect(document.querySelectorAll("button")).toHaveLength(buttons);
      expect(
        document.querySelector('a[href="https://linear.app/example/issue/REI-123"]'),
      ).not.toBeNull();
      if (_tag === "ExternalReferenceDisconnected") {
        const recovery = document.querySelector('a[href="/settings/workspace/integrations"]');
        expect(recovery?.getAttribute("target")).toBe("_blank");
        expect(recovery?.getAttribute("rel")).toBe("noopener noreferrer");
        expect(recovery?.textContent).toContain("opens in a new tab");
      }
    },
  );

  it("asks non-admin readers for workspace help instead of offering an unusable reconnect", async () => {
    const { adapter, resolve } = createAdapter(null);
    resolve.mockRejectedValue(
      Object.assign(new Error("Disconnected"), { _tag: "ExternalReferenceDisconnected" }),
    );
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: { adapter, orgId: nextWorkspace(), interactive: true },
      }),
    );
    flushSync();
    focusChip();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Ask a workspace admin"));
    expect(document.querySelector('a[href="/settings/workspace/integrations"]')).toBeNull();
  });

  it("shows a custom label with its typographic dash turned into a hyphen", () => {
    const { adapter } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue),
          interactive: true,
          editable: true,
          label: "#1691 \u2014 make agent conversations purple",
        },
      }),
    );
    flushSync();

    const trigger = document.querySelector('button[data-type="externalReference"]');
    expect(trigger?.textContent).toContain("#1691 - make agent conversations purple");
    expect(trigger?.textContent).not.toContain("\u2014");
  });

  it("preserves a custom label and opens editor details without navigating", () => {
    const { adapter } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue),
          interactive: true,
          editable: true,
          label: "the tracking issue",
        },
      }),
    );
    flushSync();

    const trigger = document.querySelector('button[data-type="externalReference"]');
    expect(trigger?.textContent).toContain("the tracking issue");
    expect(trigger?.textContent).not.toContain("Current issue title");
    expect(
      trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
    ).toBe(false);
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  });

  it("preserves modified and middle-click issue navigation from the editor button", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { adapter } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: { adapter, orgId: nextWorkspace(), interactive: true, editable: true },
      }),
    );
    flushSync();
    const trigger = document.querySelector('button[data-type="externalReference"]');
    trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
    trigger?.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, button: 1 }));

    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenLastCalledWith(issue.url, "_blank", "noopener,noreferrer");
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  });

  it("dismisses focused details with Escape", () => {
    const { adapter } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue),
          interactive: true,
        },
      }),
    );
    flushSync();

    const trigger = document.querySelector("a");
    focusChip();
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the mobile details branch on tap without a provider read", async () => {
    device.phone = true;
    const { adapter, resolve } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter,
          orgId: nextWorkspace(),
          row: connectorRecordOf(issue),
          interactive: true,
        },
      }),
    );
    flushSync();

    const trigger = document.querySelector("a");
    expect(
      trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
    ).toBe(false);
    flushSync();
    await vi.waitFor(() => expect(document.body.textContent).toContain("In Progress"));
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(resolve).not.toHaveBeenCalled();
  });

  it("shows the node title while the record is still unknown", () => {
    const { adapter } = createAdapter();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: { adapter, orgId: nextWorkspace(), complete: false, interactive: true },
      }),
    );
    flushSync();
    focusChip();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("Demo issue");
    expect(document.body.textContent).toContain("REI-123");
    expect(document.body.textContent).not.toContain("We don’t have the details");
  });
});

describe("reference chip whose query never completes", () => {
  const GRACE_TIMERS = [
    "Date",
    "clearInterval",
    "clearTimeout",
    "setInterval",
    "setTimeout",
  ] as const;

  const stall = (adapter: ExternalReferenceAdapter) =>
    mount(Harness, {
      target: document.body,
      props: { adapter, orgId: nextWorkspace(), complete: false, interactive: true },
    });

  const elapseGrace = async () => {
    await vi.advanceTimersByTimeAsync(700);
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
  };

  it("asks the adapter once the grace passes and keeps the failure private", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter, resolve } = createAdapter();
    resolve.mockRejectedValue(
      Object.assign(new Error("sensitive upstream error"), {
        _tag: "ExternalReferenceUnavailable",
      }),
    );
    mounted.push(stall(adapter));
    flushSync();
    focusChip();

    expect(resolve).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("couldn’t be loaded");

    await elapseGrace();

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Issue details couldn’t be loaded");
    expect(document.body.textContent).not.toContain("sensitive upstream error");
  });

  it("renders the resolved issue while no row has arrived", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter, resolve } = createAdapter();
    mounted.push(stall(adapter));
    flushSync();
    focusChip();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("Demo issue");

    await elapseGrace();

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(document.querySelector("a")?.textContent?.trim()).toBe("Current issue title");
    expect(document.body.textContent).toContain("In Progress");
    expect(document.body.textContent).toContain("Reintersect");
    expect(document.body.textContent).not.toContain("We don’t have the details");
  });

  it("lets the row take over from the resolved details when Zero catches up", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter } = createAdapter();
    const component = stall(adapter);
    mounted.push(component);
    flushSync();
    focusChip();
    await elapseGrace();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("Current issue title");

    component.deliver(connectorRecordOf(issue, { title: "Row issue title" }));
    flushSync();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("Row issue title");
    expect(document.body.textContent).toContain("Row issue title");
    expect(document.body.textContent).not.toContain("Current issue title");
  });

  it("never asks when the record arrives before the grace passes", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter, resolve } = createAdapter();
    const component = stall(adapter);
    mounted.push(component);
    flushSync();

    await vi.advanceTimersByTimeAsync(300);
    component.deliver(connectorRecordOf(issue));
    flushSync();

    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(5000);
    flushSync();

    expect(resolve).not.toHaveBeenCalled();
    expect(document.querySelector("a")?.textContent?.trim()).toBe("Current issue title");
  });

  it("turns busy only once the grace window issues the ask and stays busy until the row arrives", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter, resolve } = createAdapter();
    resolve.mockReturnValue(new Promise<ExternalReferenceDetails>(() => undefined));
    const component = stall(adapter);
    mounted.push(component);
    flushSync();
    focusChip();

    const chip = () => document.querySelector("a");

    expect(chip()?.getAttribute("aria-busy")).toBeNull();
    expect(chip()?.firstElementChild?.querySelector("svg")?.getAttribute("class")).not.toContain(
      "animate-spin",
    );
    expect(chip()?.textContent?.trim()).toBe("Demo issue");
    expect(document.body.textContent).not.toContain("Fetching from Linear");
    expect(resolve).not.toHaveBeenCalled();

    await elapseGrace();

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(chip()?.getAttribute("aria-busy")).toBe("true");
    expect(chip()?.firstElementChild?.querySelector("svg")?.getAttribute("class")).toContain(
      "animate-spin",
    );
    expect(document.body.textContent).toContain("Fetching from Linear");

    component.deliver(connectorRecordOf(issue));
    flushSync();

    expect(chip()?.getAttribute("aria-busy")).toBeNull();
    expect(document.body.textContent).not.toContain("Fetching from Linear");
  });

  it("stops being busy when the ask is rejected", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter, resolve } = createAdapter();
    resolve.mockRejectedValue(
      Object.assign(new Error("sensitive upstream error"), {
        _tag: "ExternalReferenceUnavailable",
      }),
    );
    mounted.push(stall(adapter));
    flushSync();

    expect(document.querySelector("a")?.getAttribute("aria-busy")).toBeNull();

    await elapseGrace();

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(document.querySelector("a")?.getAttribute("aria-busy")).toBeNull();
    expect(document.body.textContent).not.toContain("Fetching from Linear");
  });

  it("clears the grace timer when the reference goes away", async () => {
    vi.useFakeTimers({ toFake: [...GRACE_TIMERS] });
    const { adapter, resolve } = createAdapter();
    const component = stall(adapter);
    flushSync();

    expect(vi.getTimerCount()).toBe(1);

    await unmount(component);

    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(5000);

    expect(resolve).not.toHaveBeenCalled();
  });
});

describe("web references", () => {
  const WEB_TIMERS = ["clearInterval", "clearTimeout", "setInterval", "setTimeout"] as const;

  const webAttrs = {
    provider: "web",
    identifier: WEB_DETAILS_HERO.identifier,
    url: WEB_DETAILS_HERO.url,
    title: null,
  } as const;

  const createWebAdapter = () => {
    const resolve = vi.fn<ExternalReferenceAdapter["resolve"]>(async () => WEB_DETAILS_HERO);
    const requestRefresh = vi.fn<NonNullable<ExternalReferenceAdapter["requestRefresh"]>>(
      async () => undefined,
    );
    const adapter: ExternalReferenceAdapter = {
      resolve,
      requestRefresh,
      settingsHref: () => undefined,
      accountSettingsHref: () => undefined,
      scopeKey: () => "workspace-1",
    };

    return { adapter, resolve, requestRefresh };
  };

  const mountStore = (props: Omit<ComponentProps<typeof StoreHarness>, "orgId">) => {
    const component = mount(StoreHarness, {
      target: document.body,
      props: { orgId: nextWorkspace(), ...props },
    });
    mounted.push(component);
    flushSync();

    return component;
  };

  it("resolves a web target once after the grace when the query never completes", async () => {
    vi.useFakeTimers({ toFake: [...WEB_TIMERS] });
    const { adapter, resolve } = createWebAdapter();
    mountStore({ adapter, attrs: webAttrs, complete: false });

    expect(resolve).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(700);
    flushSync();

    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith({
      provider: "web",
      kind: "page",
      identifier: WEB_DETAILS_HERO.identifier,
      url: WEB_DETAILS_HERO.url,
    });

    await vi.advanceTimersByTimeAsync(5000);

    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("shows the fallback title while the page is still being fetched", async () => {
    vi.useFakeTimers({ toFake: [...WEB_TIMERS] });
    const { adapter, resolve } = createWebAdapter();
    resolve.mockReturnValue(new Promise<ExternalReferenceDetails>(() => undefined));
    const component = mountStore({
      adapter,
      attrs: webAttrs,
      complete: false,
      fallback: { title: "How links become cards", siteName: "Example Journal" },
    });

    await vi.advanceTimersByTimeAsync(700);
    flushSync();

    expect(component.reference.fetching).toBe(true);
    expect(component.reference.recordTitle).toBe("How links become cards");
    expect(component.reference.fallback?.siteName).toBe("Example Journal");
  });

  it("never polls a live web page, even with the preview open", async () => {
    vi.useFakeTimers({ toFake: [...WEB_TIMERS] });
    const { adapter, requestRefresh } = createWebAdapter();
    const fresh = {
      ...WEB_DETAILS_HERO,
      crawlStatus: "pending" as const,
      fetchedAt: new Date().toISOString(),
    };
    const component = mountStore({
      adapter,
      attrs: webAttrs,
      row: connectorRecordOf(fresh),
    });

    component.open();
    flushSync();

    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(120_000);

    expect(requestRefresh).not.toHaveBeenCalled();
  });

  it("asks once for a fresh crawl when a stale page opens", async () => {
    vi.useFakeTimers({ toFake: [...WEB_TIMERS] });
    const { adapter, requestRefresh } = createWebAdapter();
    const stale = {
      ...WEB_DETAILS_HERO,
      fetchedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const component = mountStore({ adapter, attrs: webAttrs, row: connectorRecordOf(stale) });

    expect(requestRefresh).not.toHaveBeenCalled();

    component.open();
    flushSync();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(requestRefresh).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("serves image sources only for web pages that carry an image", () => {
    const { adapter } = createWebAdapter();
    const component = mountStore({
      adapter,
      attrs: webAttrs,
      row: connectorRecordOf(WEB_DETAILS_HERO),
    });

    expect(component.reference.imageSources?.sizes).toBe(
      "(max-width: 639px) calc(100vw - 32px), 440px",
    );
    expect(component.reference.imageSources?.width).toBe(1200);
  });
});

describe("reference chip sizes and hooks", () => {
  const issueAttrs = {
    provider: "linear",
    identifier: issue.identifier,
    url: issue.url,
    title: "Demo issue",
  } as const;

  const mountChip = (props: Omit<ComponentProps<typeof ChipHarness>, "orgId" | "adapter">) => {
    const { adapter } = createAdapter();
    const component = mount(ChipHarness, {
      target: document.body,
      props: { adapter, orgId: nextWorkspace(), ...props },
    });
    mounted.push(component);
    flushSync();

    return document.querySelector<HTMLElement>('[data-type="externalReference"]');
  };

  it("renders the compact chip with a smaller glyph and a shorter title", () => {
    const chip = mountChip({ attrs: issueAttrs, row: connectorRecordOf(issue), size: "compact" });

    expect(chip?.className).toBe(REFERENCE_CHIP_COMPACT_CLASS);
    expect(chip?.firstElementChild?.className).toContain("size-3.5");
    expect(chip?.querySelector(".max-w-\\[14rem\\]")?.textContent).toBe("Current issue title");
    expect(chip?.getAttribute("aria-label")).toBe("Linear issue: REI-123, Current issue title");
  });

  it("reports an open once per opening, only after the record is ready", () => {
    const onOpen = vi.fn();
    const chip = mountChip({ attrs: issueAttrs, row: connectorRecordOf(issue), onOpen });

    expect(onOpen).not.toHaveBeenCalled();

    chip?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    chip?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    expect(onOpen).toHaveBeenCalledTimes(1);

    chip?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    chip?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("never reports an open while the record is not ready", () => {
    const onOpen = vi.fn();
    const chip = mountChip({ attrs: issueAttrs, row: placeholderRecordOf(issue), onOpen });

    chip?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    expect(chip?.getAttribute("aria-expanded")).toBe("true");
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers the edit actions below the preview only when editable", () => {
    const onAction = vi.fn();
    const chip = mountChip({
      attrs: issueAttrs,
      row: connectorRecordOf(issue),
      editable: true,
      onAction,
    });

    chip?.click();
    flushSync();

    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button[data-action]"));
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      "Show as block",
      "Show as link",
      "Copy link",
      "Remove",
    ]);

    buttons[0]?.click();
    flushSync();
    expect(onAction).toHaveBeenCalledWith("block");
    expect(chip?.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the edit actions out of a read-only chip", () => {
    const chip = mountChip({ attrs: issueAttrs, row: connectorRecordOf(issue), onAction: vi.fn() });

    chip?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    expect(document.querySelector("button[data-action]")).toBeNull();
  });
});
