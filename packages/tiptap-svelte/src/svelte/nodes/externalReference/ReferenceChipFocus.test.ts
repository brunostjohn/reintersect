// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import { ExternalReferenceUnavailable } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectorRecordOf } from "./connectorRecordFixtures";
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

const uiStubs = vi.hoisted(() => {
  const create = async () => {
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
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const recovered: ExternalReferenceDetails = {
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
};

let workspaces = 0;

const nextWorkspace = () => {
  workspaces += 1;

  return `focus-workspace-${workspaces}`;
};

const createAdapter = () => {
  const resolve = vi.fn<ExternalReferenceAdapter["resolve"]>(() =>
    Promise.reject(new ExternalReferenceUnavailable({ message: "Fixture unavailable" })),
  );
  const adapter: ExternalReferenceAdapter = {
    resolve,
    settingsHref: () => "/settings/workspace/integrations",
    accountSettingsHref: () => "/settings/agents/connectors",
    scopeKey: () => "focus-fixture",
  };

  return { adapter, resolve };
};

const requiredElement = <Element extends HTMLElement>(selector: string) => {
  const element = document.querySelector<Element>(selector);
  if (!element) throw new Error(`Missing fixture element: ${selector}`);

  return element;
};

describe.each([false, true])(
  "reference chip focus with real UI primitives, editable=%s",
  (editable) => {
    const openFailedCard = () => {
      const { adapter, resolve } = createAdapter();
      const component = mount(Harness, {
        target: document.body,
        props: { adapter, orgId: nextWorkspace(), interactive: true, editable },
      });
      mounted.push(component);
      flushSync();
      const trigger = requiredElement<HTMLElement>('[data-type="externalReference"]');
      trigger.focus();
      flushSync();

      return { component, resolve, trigger };
    };

    it("keeps recovery controls open across trigger and card focus, then closes on departure", async () => {
      const { trigger } = openFailedCard();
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
        const { trigger } = openFailedCard();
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
        await vi.waitFor(() => expect(document.contains(retry)).toBe(false));
      },
    );

    it("allows Escape to dismiss while a recovery control has focus", async () => {
      const { trigger } = openFailedCard();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Try again"));

      const retry = requiredElement<HTMLButtonElement>('div[role="dialog"] button');
      retry.focus();
      retry.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      flushSync();
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      await vi.waitFor(() => expect(document.contains(retry)).toBe(false));
      expect(document.activeElement).toBe(trigger);
      if (editable) {
        trigger.click();
        flushSync();
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
      }
    });

    it("moves keyboard focus to the loaded issue after a successful retry", async () => {
      const { component, resolve, trigger } = openFailedCard();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Try again"));

      const retry = requiredElement<HTMLButtonElement>('div[role="dialog"] button');
      retry.focus();
      resolve.mockImplementation(() => {
        component.deliver(connectorRecordOf(recovered));

        return Promise.resolve(recovered);
      });
      retry.click();

      await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(2));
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
