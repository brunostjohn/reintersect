import { describe, expect, it } from "vitest";
import { searchIsPending } from "./searchProgress";

const settledSearch = {
  accessScope: "token-one",
  filter: "everything",
  orgId: "org-one",
  query: "roadmap",
};

describe("searchIsPending", () => {
  it("includes the debounce window before the resource starts loading", () => {
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: null,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(true);
  });

  it("stays pending while the matching search is loading", () => {
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: true,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(true);
  });

  it("settles only when the current result matches the query, filter, and access scope", () => {
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(false);
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "people",
        loading: false,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(true);
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        orgId: "org-two",
        query: "roadmap",
      }),
    ).toBe(true);
    expect(
      searchIsPending({
        accessScope: "token-two",
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(true);
  });

  it("does not wait for searches that cannot or should not run", () => {
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: null,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        orgId: "org-one",
        query: "",
      }),
    ).toBe(false);
    expect(
      searchIsPending({
        accessScope: undefined,
        current: null,
        enabled: false,
        failed: false,
        filter: "everything",
        loading: false,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(false);
    expect(
      searchIsPending({
        accessScope: "token-one",
        current: null,
        enabled: true,
        failed: true,
        filter: "everything",
        loading: false,
        orgId: "org-one",
        query: "roadmap",
      }),
    ).toBe(false);
  });
});
