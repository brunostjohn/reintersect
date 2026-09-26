import { createRawSnippet, flushSync, type Snippet } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAppShellContext } from "./appShell.svelte";

const route = vi.hoisted(() => ({ id: "/people/[id]" }));
vi.mock("$app/state", () => ({ page: { route } }));

vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  setContext: vi.fn(),
}));

const cleanups = new Set<() => void>();

const makeSlot = () => createRawSnippet(() => ({ render: () => "<span></span>" }));

beforeEach(() => {
  route.id = "/people/[id]";
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
});

describe("app shell mobile topbar slot", () => {
  it("hides the outgoing route's slot before its cleanup runs", () => {
    const shell = setAppShellContext();
    const slot = makeSlot();
    const release = shell.setMobileTopbar(slot);

    route.id = "/";
    expect(shell.mobileTopbar).toBeNull();

    const nextSlot = makeSlot();
    shell.setMobileTopbar(nextSlot);
    release();
    expect(shell.mobileTopbar).toBe(nextSlot);
  });

  it("starts empty", () => {
    const shell = setAppShellContext();

    expect(shell.mobileTopbar).toBeNull();
  });

  it("registers a slot and clears it on release", () => {
    const shell = setAppShellContext();
    const slot = makeSlot();

    const release = shell.setMobileTopbar(slot);
    expect(shell.mobileTopbar).toBe(slot);

    release();
    expect(shell.mobileTopbar).toBeNull();
  });

  it("lets the last writer win and ignores a stale release", () => {
    const shell = setAppShellContext();
    const first = makeSlot();
    const second = makeSlot();

    const releaseFirst = shell.setMobileTopbar(first);
    const releaseSecond = shell.setMobileTopbar(second);
    releaseFirst();
    expect(shell.mobileTopbar).toBe(second);

    releaseSecond();
    expect(shell.mobileTopbar).toBeNull();
  });

  it("notifies readers when the slot changes", () => {
    const shell = setAppShellContext();
    const slot = makeSlot();
    const seen: (Snippet | null)[] = [];

    cleanups.add(
      $effect.root(() => {
        $effect(() => {
          seen.push(shell.mobileTopbar);
        });
      }),
    );
    flushSync();

    const release = shell.setMobileTopbar(slot);
    flushSync();
    release();
    flushSync();

    expect(seen).toEqual([null, slot, null]);
  });
});
