import type { PageLoad } from "./$types";
import { describe, expect, it, vi } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import { config, load } from "./+page";

type LoadEvent = Parameters<PageLoad>[0];

const NO_STORE = { "cache-control": "private, no-store" };

const loadLanding = (search = "") => {
  const setHeaders = vi.fn();
  const result = load({
    url: new URL(`https://shared.reintersect.test/connect/join${search}`),
    setHeaders,
  } as unknown as LoadEvent);

  return { setHeaders, result };
};

describe("the join landing without a token", () => {
  it("is never cached by ISR", () => {
    expect(config).toStrictEqual({ isr: false });
  });

  it.each([
    ["?slack=expired", "slack"],
    ["?discord=expired", "discord"],
  ] as const)("explains a timed-out install for %s with a 200", (search, timedOut) => {
    const { setHeaders, result } = loadLanding(search);

    expect(result).toStrictEqual({ timedOut });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith(NO_STORE);
  });

  it.each(["", "?slack=granted", "?discord=granted"])("answers 404 for %j", (search) => {
    const { setHeaders, result } = loadLanding(search);

    expect(result).toStrictEqual({ timedOut: null });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      ...NO_STORE,
      [SHARED_STATUS_HEADER]: "404",
    });
  });
});
