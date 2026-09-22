// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import { ExternalReferenceUnavailable } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./Harness.test.svelte";

vi.hoisted(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

vi.mock("@reintersect/ui", async () => {
  const { Popover } = await import("bits-ui");
  const { cn, mergeProps } = await import("@reintersect/ui/utils");
  const { default: Primitive } = await import("./Primitive.test.svelte");
  const { default: Content } = await import("./PopoverContent.test.svelte");

  return {
    Popover: { ...Popover, Content },
    cn,
    mergeProps,
    useIsPhone: () => ({ current: false }),
    useTimestamp: () => ({ time: "now" }),
    Skeleton: Primitive,
  };
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const fetchIssue = vi.fn<() => Promise<ExternalReferenceDetails>>(() =>
  Promise.reject(new ExternalReferenceUnavailable({ message: "Fixture unavailable" })),
);

const adapter: ExternalReferenceAdapter = {
  queryOptions: () => ({
    queryKey: ["focus-fixture"],
    retry: false,
    queryFn: fetchIssue,
  }),
  resolve: fetchIssue,
  scopeKey: () => "focus-fixture",
};

const requiredElement = <Element extends HTMLElement>(selector: string) => {
  const element = document.querySelector<Element>(selector);
  if (!element) throw new Error(`Missing fixture element: ${selector}`);

  return element;
};

describe.each([false, true])(
  "external reference focus with real UI primitives, editable=%s",
  (editable) => {
    it("keeps recovery controls open across trigger and card focus, then closes on departure", async () => {
      mounted.push(
        mount(Harness, { target: document.body, props: { adapter, interactive: true, editable } }),
      );
      flushSync();
      const trigger = requiredElement<HTMLElement>('[data-type="externalReference"]');
      trigger.focus();
      flushSync();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Try again"));

      vi.useFakeTimers();
      const retry = requiredElement<HTMLButtonElement>('div[role="dialog"] button');
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
      flushSync();
      await vi.advanceTimersByTimeAsync(200);

      expect(document.activeElement).toBe(retry);
      expect(document.contains(retry)).toBe(true);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      retry.click();
      await vi.advanceTimersByTimeAsync(200);
      expect(fetchIssue).toHaveBeenCalledTimes(2);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      const link = requiredElement<HTMLAnchorElement>('div[role="dialog"] a');
      link.focus();
      flushSync();
      await vi.advanceTimersByTimeAsync(200);
      expect(document.activeElement).toBe(link);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      trigger.focus();
      flushSync();
      await vi.advanceTimersByTimeAsync(200);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      link.focus();
      flushSync();
      const outside = document.createElement("button");
      document.body.append(outside);
      outside.focus();
      flushSync();
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(outside);
    });

    it.each(["externalReference", "mention"])(
      "closes a focused card when hovering another %s",
      async (type) => {
        mounted.push(
          mount(Harness, {
            target: document.body,
            props: { adapter, interactive: true, editable },
          }),
        );
        flushSync();
        const trigger = requiredElement<HTMLElement>('[data-type="externalReference"]');
        trigger.focus();
        await vi.waitFor(() => expect(document.body.textContent).toContain("Try again"));
        const retry = requiredElement<HTMLButtonElement>('div[role="dialog"] button');
        retry.focus();
        flushSync();
        retry.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
        flushSync();
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        const next = document.createElement("a");
        next.dataset.type = type;
        document.body.append(next);
        next.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
        flushSync();
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(document.contains(retry)).toBe(false);
      },
    );

    it("allows Escape to dismiss while a recovery control has focus", async () => {
      mounted.push(
        mount(Harness, { target: document.body, props: { adapter, interactive: true, editable } }),
      );
      flushSync();
      const trigger = requiredElement<HTMLElement>('[data-type="externalReference"]');
      trigger.focus();
      flushSync();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Try again"));

      const retry = requiredElement<HTMLButtonElement>('div[role="dialog"] button');
      retry.focus();
      retry.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      flushSync();
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(document.contains(retry)).toBe(false);
      expect(document.activeElement).toBe(trigger);
      if (editable) {
        trigger.click();
        flushSync();
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
      }
    });

    it("moves keyboard focus to the loaded issue after a successful retry", async () => {
      mounted.push(
        mount(Harness, { target: document.body, props: { adapter, interactive: true, editable } }),
      );
      flushSync();
      const trigger = requiredElement<HTMLElement>('[data-type="externalReference"]');
      trigger.focus();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Try again"));

      fetchIssue.mockResolvedValueOnce({
        provider: "linear",
        identifier: "REI-123",
        url: "https://linear.app/example/issue/REI-123",
        title: "Recovered issue",
        description: null,
        status: null,
        assignee: null,
        priority: null,
        project: null,
        statusType: null,
        statusColor: null,
        priorityValue: null,
        teamName: null,
        updatedAt: null,
      });
      const retry = requiredElement<HTMLButtonElement>('div[role="dialog"] button');
      retry.focus();
      retry.click();

      await vi.waitFor(() => expect(document.body.textContent).toContain("Recovered issue"));
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(
          requiredElement<HTMLAnchorElement>('div[role="dialog"] a'),
        ),
      );
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
    });
  },
);
