// @vitest-environment jsdom

import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { MentionTargetArgs, PersonMentionData } from "#svelte/nodes/mention/types.ts";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { mentionDataStub } from "#svelte/nodes/mention/mentionDataFixtures.ts";
import QuoteAuthorDetails from "./QuoteAuthorDetails.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: FacehashAvatar } = await import(
      "#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"
    );

    return {
      cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
      FacehashAvatar,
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
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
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

const ADA: PersonMentionData = {
  name: "Ada Lovelace",
  imageUrl: "https://apollo.test/avatars/ada.png",
  imageSrcset: undefined,
  href: "/people/member-1",
  role: "member",
  subtitle: null,
  timeZone: null,
};

const queryWith = (status: ReactiveQuery<PersonMentionData>["status"]) => ({
  current: undefined,
  status,
  stale: false,
  error: status === "error" ? new Error("Query failed") : undefined,
  details: { source: "static" as const },
});

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (query: ReactiveQuery<PersonMentionData>) => {
  const personLookup = vi.fn((_args: () => MentionTargetArgs) => query);

  mounted.push(
    mount(QuoteAuthorDetails, {
      target: document.body,
      props: {
        data: mentionDataStub({ usePerson: personLookup }),
        memberId: "member-1",
        name: "Ada",
      },
    }),
  );
  flushSync();

  return personLookup;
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

describe("QuoteAuthorDetails", () => {
  it("looks the quote's author up as a person", () => {
    const personLookup = render(settledQuery(ADA));
    const [args] = personLookup.mock.calls[0] ?? [];

    expect(args?.()).toEqual({ id: "member-1" });
  });

  it("shows the same person card a mention shows", () => {
    render(settledQuery(ADA));

    expect(document.body.textContent).toContain("Ada Lovelace");
    expect(document.querySelector("img")?.getAttribute("src")).toBe(
      "https://apollo.test/avatars/ada.png",
    );
  });

  it("shows the error card when the lookup fails", () => {
    render(queryWith("error"));

    expect(document.querySelector("[role='alert']")?.textContent).toContain(
      m.mentions_error_card_title(),
    );
  });

  it("shows the unavailable card for someone the viewer can't see", () => {
    render(settledQuery());

    expect(document.body.textContent).toContain(m.circles_reference_person_unavailable());
  });

  it("shows only the skeleton while the person loads", () => {
    render(queryWith("loading"));

    expect(document.querySelector("[role='alert']")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.textContent).not.toContain(m.circles_reference_person_unavailable());
  });
});
