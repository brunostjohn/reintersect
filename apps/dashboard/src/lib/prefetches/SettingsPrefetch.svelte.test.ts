import type { SettingsRoutePrefetchOptions } from "$lib/prefetches/settings/types";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import SettingsPrefetch from "./SettingsPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  routePrefetch: vi.fn((_getOptions: () => SettingsRoutePrefetchOptions) => undefined),
}));

vi.mock("$lib/prefetches/settings/useSettingsRoutePrefetch.svelte", () => ({
  useSettingsRoutePrefetch: mocks.routePrefetch,
}));

afterEach(cleanup);

it("warms the settings landing with the default intent retention", () => {
  render(SettingsPrefetch);

  expect(mocks.routePrefetch).toHaveBeenCalledOnce();
  expect(mocks.routePrefetch.mock.calls[0]?.[0]()).toEqual({ href: "/settings" });
});

it("warms the settings destination it is pointed at", () => {
  render(SettingsPrefetch, { props: { href: "/settings/circle/design/members" } });

  expect(mocks.routePrefetch.mock.calls.at(-1)?.[0]()).toEqual({
    href: "/settings/circle/design/members",
  });
});
