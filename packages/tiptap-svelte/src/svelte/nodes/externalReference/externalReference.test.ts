// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import { ExternalReferenceRateLimited } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./Harness.test.svelte";

const device = vi.hoisted(() => ({ phone: false }));

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));

vi.mock("@reintersect/ui", async () => {
  const { default: Primitive } = await import("./Primitive.test.svelte");

  return {
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    Popover: { Root: Primitive, Trigger: Primitive, Content: Primitive },
    Drawer: { Root: Primitive, Trigger: Primitive, Content: Primitive, Title: Primitive },
    mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
    useIsPhone: () => ({ current: device.phone }),
    useTimestamp: () => ({ time: "2h ago" }),
    Skeleton: Primitive,
  };
});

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

const createAdapter = (staleTime = 30_000) => {
  const fetchIssue = vi.fn(async () => issue);
  const adapter: ExternalReferenceAdapter = {
    linearWorkspaceSettingsHref: "/settings/workspace/integrations",
    queryOptions: (target) => ({
      queryKey: ["workspace-1", target.identifier],
      queryFn: fetchIssue,
      gcTime: 120_000,
      staleTime,
    }),
    resolve: fetchIssue,
    scopeKey: () => "workspace-1",
  };

  return { adapter, fetchIssue };
};

describe("external references", () => {
  it.each([false, true])(
    "waits for the rate-limit deadline without auto-retry with cached details %s",
    async (cached) => {
      const { adapter, fetchIssue } = createAdapter(0);
      mounted.push(
        mount(Harness, { target: document.body, props: { adapter, interactive: true } }),
      );
      flushSync();
      const trigger = document.querySelector("a");

      if (cached) {
        trigger?.dispatchEvent(new FocusEvent("focus"));
        flushSync();
        await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));
        trigger?.dispatchEvent(new FocusEvent("blur"));
        await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
      }

      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      const timers = vi.getTimerCount();
      fetchIssue.mockRejectedValue(
        new ExternalReferenceRateLimited({
          message: "private upstream failure",
          retryAt: Date.now() + 3000,
        }),
      );
      trigger?.dispatchEvent(new FocusEvent("focus"));
      flushSync();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Try again in 3 seconds"));
      expect(document.body.textContent?.includes(issue.title)).toBe(cached);
      expect(document.body.textContent).not.toContain("private upstream failure");
      expect(document.querySelectorAll("button")).toHaveLength(1);
      const retry = document.querySelector<HTMLButtonElement>("button");
      expect(retry?.disabled).toBe(true);
      const reads = fetchIssue.mock.calls.length;
      retry?.click();
      expect(fetchIssue).toHaveBeenCalledTimes(reads);
      await vi.advanceTimersByTimeAsync(1000);
      flushSync();
      expect(document.body.textContent).toContain("Try again in 2 seconds");
      await vi.advanceTimersByTimeAsync(2000);
      flushSync();
      expect(document.body.textContent).toContain("You can try again now");
      expect(retry?.disabled).toBe(false);
      expect(fetchIssue).toHaveBeenCalledTimes(reads);
      expect(vi.getTimerCount()).toBe(timers);
      fetchIssue.mockResolvedValue(issue);
      retry?.click();
      await vi.waitFor(() => expect(document.body.textContent).toContain("In Progress"));
      await vi.waitFor(() => expect(document.querySelector("button")).toBeNull());
      expect(fetchIssue).toHaveBeenCalledTimes(reads + 1);
    },
  );

  it("cleans up a running rate-limit countdown when the preview closes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, fetchIssue } = createAdapter();
    fetchIssue.mockRejectedValue(
      new ExternalReferenceRateLimited({
        message: "Rate limited",
        retryAt: Date.now() + 60_000,
      }),
    );
    mounted.push(mount(Harness, { target: document.body, props: { adapter, interactive: true } }));
    flushSync();
    const timers = vi.getTimerCount();
    const trigger = document.querySelector("a");
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Try again in 60 seconds"));
    expect(vi.getTimerCount()).toBe(timers + 1);
    trigger?.dispatchEvent(new FocusEvent("blur"));
    flushSync();
    await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
    expect(vi.getTimerCount()).toBe(timers);
  });

  it("asks non-admin readers for workspace help instead of offering an unusable reconnect", async () => {
    const { adapter, fetchIssue } = createAdapter();
    fetchIssue.mockRejectedValue(
      Object.assign(new Error("Disconnected"), { _tag: "ExternalReferenceDisconnected" }),
    );
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: { ...adapter, linearWorkspaceSettingsHref: undefined },
          interactive: true,
        },
      }),
    );
    flushSync();
    document.querySelector("a")?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Ask a workspace admin"));
    expect(document.querySelector('a[href="/settings/workspace/integrations"]')).toBeNull();
  });

  it("preserves chip geometry across the interaction gate without starting a read", () => {
    const { adapter, fetchIssue } = createAdapter();
    const component = mount(Harness, { target: document.body, props: { adapter } });
    mounted.push(component);
    flushSync();

    const staticChip = document.querySelector("a");
    const originalClass = staticChip?.className;
    const originalContents = Array.from(staticChip?.children ?? [], (child) => child.outerHTML);
    expect(fetchIssue).not.toHaveBeenCalled();
    expect(staticChip?.getAttribute("data-type")).toBe("externalReference");
    expect(staticChip?.textContent?.trim()).toBe("Demo issue");
    expect(staticChip?.getAttribute("aria-label")).toBe("Linear issue: REI-123, Demo issue");

    component.activate();
    flushSync();

    expect(document.querySelector("a")?.className).toBe(originalClass);
    expect(
      Array.from(document.querySelector("a")?.children ?? [], (child) => child.outerHTML),
    ).toEqual(originalContents);
    expect(fetchIssue).not.toHaveBeenCalled();
  });

  it("fetches on focus, reuses fresh details, and refreshes only after the freshness window", async () => {
    const { adapter, fetchIssue } = createAdapter();
    const component = mount(Harness, {
      target: document.body,
      props: { adapter, interactive: true },
    });
    mounted.push(component);
    flushSync();
    const trigger = document.querySelector("a");
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();

    await vi.waitFor(() => expect(document.body.textContent).toContain("In Progress"));
    expect(fetchIssue).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("<script>unsafe()</script>");
    expect(document.body.textContent).toContain("Reintersect");
    expect(document.body.textContent).toContain("Updated 2h ago");
    expect(document.body.textContent).not.toContain("Demo Person");
    expect(document.querySelector("script")).toBeNull();

    trigger?.dispatchEvent(new FocusEvent("blur"));
    await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    await vi.waitFor(() => expect(document.body.textContent).toContain("In Progress"));
    expect(fetchIssue).toHaveBeenCalledTimes(1);
    trigger?.dispatchEvent(new FocusEvent("blur"));
    await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31_000);
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    await vi.waitFor(() => expect(fetchIssue).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["ExternalReferenceDisconnected", "Connect or reconnect Linear", false],
    ["ExternalReferenceNotFound", "isn’t available through this workspace", false],
    ["ExternalReferenceUnavailable", "These details may be out of date", true],
  ])("handles %s after details were cached", async (_tag, message, retainsDetails) => {
    const { adapter, fetchIssue } = createAdapter(0);
    mounted.push(mount(Harness, { target: document.body, props: { adapter, interactive: true } }));
    flushSync();

    const trigger = document.querySelector("a");
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    await vi.waitFor(() => expect(document.body.textContent).toContain(issue.title));

    trigger?.dispatchEvent(new FocusEvent("blur"));
    await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
    fetchIssue.mockRejectedValue(Object.assign(new Error("private upstream message"), { _tag }));
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();

    await vi.waitFor(() => expect(document.body.textContent).toContain(message));
    if (_tag === "ExternalReferenceDisconnected") {
      const recovery = document.querySelector('a[href="/settings/workspace/integrations"]');
      expect(recovery?.getAttribute("target")).toBe("_blank");
      expect(recovery?.getAttribute("rel")).toBe("noopener noreferrer");
      expect(recovery?.textContent).toContain("opens in a new tab");
    }
    expect(document.body.textContent?.includes(issue.title)).toBe(retainsDetails);
    expect(document.body.textContent).not.toContain("private upstream message");
  });

  it("preserves a custom label and opens editor details without navigating", () => {
    const { adapter } = createAdapter();
    const component = mount(Harness, {
      target: document.body,
      props: { adapter, interactive: true, editable: true, label: "the tracking issue" },
    });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector('button[data-type="externalReference"]');
    expect(trigger?.textContent).toContain("the tracking issue");
    expect(trigger?.textContent).not.toContain("Demo issue");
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
        props: { adapter, interactive: true, editable: true },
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

  it("dismisses focused details with Escape", async () => {
    const { adapter, fetchIssue } = createAdapter();
    const component = mount(Harness, {
      target: document.body,
      props: {
        adapter,
        interactive: true,
      },
    });
    mounted.push(component);
    flushSync();

    const trigger = document.querySelector("a");
    trigger?.dispatchEvent(new FocusEvent("focus"));
    flushSync();
    await vi.waitFor(() => expect(fetchIssue).toHaveBeenCalledTimes(1));
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    flushSync();
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the mobile details branch on tap and fetches the issue", async () => {
    device.phone = true;
    const { adapter, fetchIssue } = createAdapter();
    mounted.push(mount(Harness, { target: document.body, props: { adapter, interactive: true } }));
    flushSync();

    const trigger = document.querySelector("a");
    expect(
      trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
    ).toBe(false);
    flushSync();
    await vi.waitFor(() => expect(fetchIssue).toHaveBeenCalledTimes(1));
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  });

  it.each([
    ["ExternalReferenceDisconnected", "Connect or reconnect Linear"],
    ["ExternalReferenceWorkspaceMismatch", "isn’t available through this workspace"],
    ["ExternalReferenceUnavailable", "Issue details couldn’t be loaded"],
  ])("renders a safe state for %s without exposing raw failures", async (_tag, message) => {
    const { adapter, fetchIssue } = createAdapter();
    fetchIssue.mockRejectedValue(Object.assign(new Error("sensitive upstream error"), { _tag }));
    mounted.push(mount(Harness, { target: document.body, props: { adapter, interactive: true } }));
    flushSync();
    document.querySelector("a")?.dispatchEvent(new FocusEvent("focus"));
    flushSync();

    await vi.waitFor(() => expect(document.body.textContent).toContain(message));
    expect(document.body.textContent).not.toContain("sensitive upstream error");
    expect(document.querySelectorAll("button")).toHaveLength(
      _tag === "ExternalReferenceUnavailable" ? 1 : 0,
    );
    expect(
      document.querySelector('a[href="https://linear.app/example/issue/REI-123"]'),
    ).not.toBeNull();
  });
});
