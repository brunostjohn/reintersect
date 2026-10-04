import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import { describe, expect, it } from "vitest";
import { fallbackWhenNotFound, settledQuery } from "#svelte/adapters/reactiveQuery.ts";

const loadingThen = (value: string | undefined) => {
  const state: { status: ReactiveQueryStatus } = { status: "loading" };
  const query: ReactiveQuery<string> = {
    get current() {
      return state.status === "loading" ? undefined : value;
    },
    get status() {
      return state.status;
    },
    stale: false,
    error: undefined,
    details: { source: "static" },
  };

  const settle = () => {
    state.status = value === undefined ? "notFound" : "complete";
  };

  return { query, settle };
};

describe("fallbackWhenNotFound", () => {
  it("keeps the primary answer while it loads or once it finds the row", () => {
    const member = loadingThen("Fabia");
    const merged = fallbackWhenNotFound(member.query, settledQuery("Aaron"));

    expect([merged.status, merged.current]).toStrictEqual(["loading", undefined]);

    member.settle();

    expect([merged.status, merged.current]).toStrictEqual(["complete", "Fabia"]);
  });

  it("answers from the fallback once the primary finds nothing", () => {
    const member = loadingThen(undefined);
    const external = loadingThen("Aaron");
    const merged = fallbackWhenNotFound(member.query, external.query);

    member.settle();

    expect([merged.status, merged.current]).toStrictEqual(["loading", undefined]);

    external.settle();

    expect([merged.status, merged.current]).toStrictEqual(["complete", "Aaron"]);
  });

  it("stays not found when neither query finds the row", () => {
    const merged = fallbackWhenNotFound(settledQuery<string>(), settledQuery<string>());

    expect(merged.status).toBe("notFound");
  });
});
