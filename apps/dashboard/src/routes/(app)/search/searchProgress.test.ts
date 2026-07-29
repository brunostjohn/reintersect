import { describe, expect, it } from "vitest";
import { searchIsPending } from "./searchProgress";

const settledSearch = {
  filter: "everything",
  query: "roadmap",
};

describe("searchIsPending", () => {
  it("includes the debounce window before the resource starts loading", () => {
    expect(
      searchIsPending({
        current: null,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        query: "roadmap",
      }),
    ).toBe(true);
  });

  it("stays pending while the matching search is loading", () => {
    expect(
      searchIsPending({
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: true,
        query: "roadmap",
      }),
    ).toBe(true);
  });

  it("settles only when the current result matches the requested query and filter", () => {
    expect(
      searchIsPending({
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        query: "roadmap",
      }),
    ).toBe(false);
    expect(
      searchIsPending({
        current: settledSearch,
        enabled: true,
        failed: false,
        filter: "people",
        loading: false,
        query: "roadmap",
      }),
    ).toBe(true);
  });

  it("does not wait for searches that cannot or should not run", () => {
    expect(
      searchIsPending({
        current: null,
        enabled: true,
        failed: false,
        filter: "everything",
        loading: false,
        query: "",
      }),
    ).toBe(false);
    expect(
      searchIsPending({
        current: null,
        enabled: false,
        failed: false,
        filter: "everything",
        loading: false,
        query: "roadmap",
      }),
    ).toBe(false);
    expect(
      searchIsPending({
        current: null,
        enabled: true,
        failed: true,
        filter: "everything",
        loading: false,
        query: "roadmap",
      }),
    ).toBe(false);
  });
});
