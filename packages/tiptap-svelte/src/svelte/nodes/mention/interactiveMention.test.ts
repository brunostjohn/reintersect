// @vitest-environment jsdom

import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type { PersonMentionData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { mentionStatusOf } from "./dataAdapter";
import InteractiveMention from "./InteractiveMention.svelte";
import { mentionDataContext, mentionDataStub } from "./mentionDataFixtures";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: FacehashAvatar } = await import(
      "#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"
    );
    const { default: BlobatarAvatar } = await import("./BlobatarAvatarStub.test.svelte");

    return {
      BlobatarAvatar,
      cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
      FacehashAvatar,
      ReintersectMark: vi.fn(),
      Skeleton: vi.fn(),
      useIsPhone: () => ({ current: false }),
      useTimestamp: () => ({ time: "" }),
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/BlobatarAvatar", async () => ({
  default: (await uiStubs()).BlobatarAvatar,
}));
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/ReintersectMark", async () => ({
  default: (await uiStubs()).ReintersectMark,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));
vi.mock("./MentionShell.svelte", () => import("./MentionShell.test.svelte"));

const ada: PersonMentionData = {
  name: "Ada Lovelace",
  imageUrl: "https://cdn.test/ada.png",
  imageSrcset: undefined,
  href: "/people/member-ada",
  role: null,
  subtitle: "Analytical engines",
  timeZone: null,
};

const queryOf = (
  status: ReactiveQueryStatus,
  current?: PersonMentionData,
): ReactiveQuery<PersonMentionData> => ({
  current,
  status,
  stale: false,
  error: undefined,
  details: { source: "static" },
});

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (context?: Map<unknown, unknown>) => {
  const component = mount(InteractiveMention, {
    target: document.body,
    props: { id: "member-ada", text: "Ada", itemType: "person" },
    context,
  });
  mounted.push(component);
  flushSync();
};

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    })),
  );
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("InteractiveMention data adapter", () => {
  it("renders a person from a static adapter without any Zero provider", () => {
    render(mentionDataContext(mentionDataStub({ usePerson: () => settledQuery(ada) })));

    const chip = document.querySelector(".mention-chip");

    expect(chip?.getAttribute("href")).toBe("/people/member-ada");
    expect(chip?.textContent).toContain("Ada Lovelace");
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Analytical engines");
  });

  it("falls back to the static chip when no adapter is provided", () => {
    render();

    const chip = document.querySelector<HTMLElement>(".mention-chip");

    expect(chip?.getAttribute("href")).toBeNull();
    expect(chip?.dataset.mentionType).toBe("person");
    expect(chip?.textContent).toContain("Ada");
  });
});

describe("mentionStatusOf", () => {
  it.each([
    ["loading", undefined, "loading"],
    ["incomplete", ada, "available"],
    ["complete", ada, "available"],
    ["notFound", undefined, "unavailable"],
    ["error", undefined, "error"],
  ] as const)("maps a %s query to %s", (status, current, expected) => {
    expect(mentionStatusOf(queryOf(status, current))).toBe(expected);
  });

  it("keeps a found target loading until it resolves", () => {
    expect(mentionStatusOf(queryOf("complete", ada), ({ href }) => href === "/elsewhere")).toBe(
      "loading",
    );
  });
});
