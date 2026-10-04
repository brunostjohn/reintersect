// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { referenceSearchFor, referenceSlashCommands } from "./referenceCommands";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    COMPACT_MENU_CONTENT_CLASS: "compact-menu",
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    syncShimmerPhase: () => undefined,
    useIsPhone: () => ({ current: false }),
    useTimestamp: () => ({ time: "2h ago" }),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});

describe("reference slash commands", () => {
  it("collects one slash command per searchable provider", () => {
    expect(referenceSlashCommands.map(({ provider }) => provider).sort()).toEqual([
      "github",
      "granola",
      "linear",
    ]);
  });

  it("routes a query to the provider it names", () => {
    expect(referenceSearchFor("granola weekly")).toMatchObject({ query: "weekly" });
    expect(referenceSearchFor("linear REI-1")).toMatchObject({ query: "REI-1" });
    expect(referenceSearchFor("github issues login")).toMatchObject({ query: "issues login" });
    expect(referenceSearchFor("granola")).toMatchObject({ query: "" });
    expect(referenceSearchFor("table")).toBeUndefined();
  });
});
