import { cleanup, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentLimitErrorCardPlayground from "./AgentLimitErrorCardPlayground.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$lib/components/zero", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/zero")>()),
  useZeroMutation: () => ({ mutate: vi.fn() }),
}));

const tryAgain = () => screen.queryByRole("button", { name: /Try again/ });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AgentLimitErrorCard", () => {
  it.each(["loading", "error"] as const)(
    "keeps Try again while the accounts are %s, since another one may be ready",
    (accounts) => {
      render(AgentLimitErrorCardPlayground, { props: { accounts } });

      expect(tryAgain()).not.toBeNull();
      expect(screen.queryByRole("button", { name: "Add account" })).toBeNull();
    },
  );

  it("hides Try again only once every account is known to be limited", () => {
    render(AgentLimitErrorCardPlayground, { props: { accounts: "limited" } });

    expect(tryAgain()).toBeNull();
    expect(screen.getByRole("button", { name: "Resume when available" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add account" })).toBeTruthy();
  });

  it("offers Try again when another account's limit lifts while the card is open", () => {
    render(AgentLimitErrorCardPlayground, { props: { accounts: "freeing" } });

    expect(tryAgain()).toBeNull();

    vi.advanceTimersByTime(10_000);
    flushSync();

    expect(tryAgain()).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Add account" })).toBeNull();
  });
});
