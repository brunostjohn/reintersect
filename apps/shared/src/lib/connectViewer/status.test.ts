import { ViewerRequestError } from "@reintersect/connect-svelte/failure";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it } from "vitest";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import {
  settledViewerFailure,
  showsViewerContent,
  viewerPageFailure,
  viewerPageHeaders,
} from "./status";

const rejected = (status: number, reason: string | null) =>
  new ViewerRequestError({ status, reason });

const INVALID = rejected(404, "ConnectLinkInvalidError");

const MISSING = rejected(404, "NotFoundError");

const DOWN = rejected(503, null);

const SIGN_IN = rejected(401, "ConnectViewSignInRequiredError");

const NOT_MEMBER = rejected(403, "ConnectViewNotOnRosterError");

describe("showsViewerContent", () => {
  it.each([
    [null, true],
    ["missing", true],
    ["failed", true],
    ["invalid", false],
    ["signIn", false],
    ["notMember", false],
  ] as const)("is %s for %s", (failure, shown) => {
    expect(showsViewerContent(failure)).toBe(shown);
  });
});

describe("viewerPageFailure", () => {
  it("is null when every query settled with data", () => {
    expect(viewerPageFailure([{ data: {}, error: null }])).toBeNull();
  });

  it("puts a rotated key ahead of a missing conversation and an outage", () => {
    expect(
      viewerPageFailure([
        { data: undefined, error: DOWN },
        { data: undefined, error: MISSING },
        { data: undefined, error: INVALID },
      ]),
    ).toBe("invalid");
    expect(
      viewerPageFailure([
        { data: undefined, error: DOWN },
        { data: undefined, error: MISSING },
      ]),
    ).toBe("missing");
  });

  it("asks for sign-in ahead of a missing conversation, but never ahead of a dead link", () => {
    expect(
      viewerPageFailure([
        { data: undefined, error: MISSING },
        { data: undefined, error: SIGN_IN },
      ]),
    ).toBe("signIn");
    expect(
      viewerPageFailure([
        { data: undefined, error: SIGN_IN },
        { data: undefined, error: NOT_MEMBER },
      ]),
    ).toBe("notMember");
    expect(
      viewerPageFailure([
        { data: undefined, error: SIGN_IN },
        { data: undefined, error: INVALID },
      ]),
    ).toBe("invalid");
  });

  it("hides loaded data once a refetch finds the session gone", () => {
    expect(viewerPageFailure([{ data: {}, error: SIGN_IN }])).toBe("signIn");
  });

  it("keeps showing loaded data through a failed background refetch", () => {
    expect(viewerPageFailure([{ data: {}, error: DOWN }])).toBeNull();
  });

  it("still cuts access when a refetch finds the key rotated", () => {
    expect(viewerPageFailure([{ data: {}, error: INVALID }])).toBe("invalid");
  });
});

describe("settledViewerFailure", () => {
  it("reads the failures the prefetch left in the cache", async () => {
    const queryClient = new QueryClient();

    await queryClient.prefetchQuery({
      queryKey: ["circle"],
      queryFn: () => Promise.reject(INVALID),
      retry: false,
    });
    await queryClient.prefetchQuery({ queryKey: ["page"], queryFn: () => Promise.resolve([]) });

    expect(settledViewerFailure({ queryClient, queryKeys: [["circle"], ["page"]] })).toBe(
      "invalid",
    );
  });
});

describe("viewerPageHeaders", () => {
  it.each([
    [null, {}],
    ["invalid", { [SHARED_STATUS_HEADER]: "404" }],
    ["missing", { [SHARED_STATUS_HEADER]: "404" }],
    ["failed", { [SHARED_STATUS_HEADER]: "503" }],
    ["signIn", {}],
    ["notMember", {}],
  ] as const)("answers %s with no-store and its status", (failure, status) => {
    expect(viewerPageHeaders(failure)).toEqual({
      "cache-control": "private, no-store",
      ...status,
    });
  });
});
