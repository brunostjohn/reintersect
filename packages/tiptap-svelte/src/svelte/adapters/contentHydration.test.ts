// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContentHydrationHarness from "./ContentHydrationHarness.test.svelte";

const CLOSES_AT = Date.UTC(2026, 9, 2, 17, 30);

const LOCAL_DEADLINE = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
}).format(CLOSES_AT);

const mounted: Array<ReturnType<typeof mount>> = [];

const textOf = (testId: string) =>
  document.querySelector(`[data-testid="${testId}"]`)?.textContent?.replaceAll(" ", " ");

const mountHarness = (gated: boolean) => {
  mounted.push(
    mount(ContentHydrationHarness, { target: document.body, props: { gated, at: CLOSES_AT } }),
  );
};

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({
      matches: true,
      media,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("content hydration gate", () => {
  it("renders the server's desktop and UTC markup until the host has mounted", () => {
    mountHarness(true);

    expect(textOf("layout")).toBe("desktop");
    expect(textOf("deadline")).toBe("Oct 2, 2026, 5:30 PM UTC");

    flushSync();

    expect(textOf("layout")).toBe("phone");
    expect(textOf("deadline")).toBe(LOCAL_DEADLINE.replaceAll(" ", " "));
  });

  it("treats a host without the gate as hydrated from the first frame", () => {
    mountHarness(false);

    expect(textOf("layout")).toBe("phone");
    expect(textOf("deadline")).toBe(LOCAL_DEADLINE.replaceAll(" ", " "));
  });
});
