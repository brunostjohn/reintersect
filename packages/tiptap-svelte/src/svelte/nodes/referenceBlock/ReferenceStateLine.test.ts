// @vitest-environment jsdom

import type { StateLine } from "@reintersect/effect/referenceLines";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReferenceStateLine from "./ReferenceStateLine.svelte";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    syncShimmerPhase: () => undefined,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const NOW = Date.parse("2026-09-25T10:00:00.000Z");

const render = (line: StateLine, now = NOW) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(ReferenceStateLine, { target, props: { line, now } }));
  flushSync();

  return target;
};

const dotOf = (target: HTMLElement) => target.querySelector("[aria-hidden]")?.className ?? "";

describe("ReferenceStateLine", () => {
  it.each([
    ["neutral", "bg-muted-foreground"],
    ["progress", "bg-yellow-700"],
    ["success", "bg-green-700"],
    ["failure", "bg-red-700"],
    ["warning", "bg-yellow-700"],
  ] as const)("colours a terminal %s dot", (tone, colour) => {
    const target = render({ text: "Merged", tone, live: false, since: null });

    expect(dotOf(target)).toContain(colour);
    expect(target.querySelector(".shimmer")).toBeNull();
    expect(target.textContent).not.toContain("·");
  });

  it("shimmers a live line and uses the signal dot", () => {
    const target = render({ text: "CI running…", tone: "progress", live: true, since: null });

    expect(dotOf(target)).toContain("bg-brand-600");
    expect(target.querySelector(".shimmer")?.textContent).toBe("CI running…");
  });

  it("counts seconds under a minute", () => {
    const since = new Date(NOW - 42_000);
    const target = render({ text: "CI running…", tone: "progress", live: true, since });

    expect(target.querySelector(".tabular-nums")?.textContent).toBe(" · 42 s");
  });

  it("switches to minutes after a minute", () => {
    const since = new Date(NOW - 5 * 60_000);
    const target = render({ text: "CI running…", tone: "progress", live: true, since });

    expect(target.querySelector(".tabular-nums")?.textContent).toBe(" · 5 min");
  });

  it("shows no elapsed time for a terminal line with a start", () => {
    const since = new Date(NOW - 42_000);
    const target = render({ text: "Passed", tone: "success", live: false, since });

    expect(target.querySelector(".tabular-nums")).toBeNull();
  });
});
