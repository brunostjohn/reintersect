// @vitest-environment jsdom

import type { NavigationTarget } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Harness from "./NavigationPrefetchHarness.test.svelte";

const { prefetchNavigation, adapter } = vi.hoisted(() => ({
  prefetchNavigation: vi.fn<(getTarget: () => NavigationTarget | undefined) => void>(),
  adapter: { enabled: true },
}));

vi.mock("#svelte/nodes/mention/searchContext.ts", () => ({
  useOptionalMentionAdapter: () => (adapter.enabled ? { prefetchNavigation } : undefined),
}));

const mounted: Array<ReturnType<typeof mount>> = [];
const render = () => {
  const component = mount(Harness, { target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

beforeEach(() => {
  prefetchNavigation.mockClear();
  adapter.enabled = true;
});
afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

it("gives the host one reactive getter for the consumer's resolved navigation intent", () => {
  const component = render();
  expect(prefetchNavigation).toHaveBeenCalledOnce();
  const getTarget = prefetchNavigation.mock.calls[0]?.[0];
  expect(getTarget?.()).toBeUndefined();

  const target = { kind: "person", id: "member-1", href: "/people/member-1" } as const;
  component.setTarget(target);
  flushSync();
  expect(getTarget?.()).toEqual(target);
  component.setTarget(undefined);
  flushSync();
  expect(getTarget?.()).toBeUndefined();
  expect(prefetchNavigation).toHaveBeenCalledOnce();
});

it("does not require an application adapter for navigation prefetch", () => {
  adapter.enabled = false;
  render();
  expect(prefetchNavigation).not.toHaveBeenCalled();
});
