// @vitest-environment jsdom

import type { PersonMentionData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { mentionDataStub } from "./mentionDataFixtures";
import PersonMention from "./PersonMention.svelte";

const person: PersonMentionData = {
  name: "Ada",
  imageUrl: "https://apollo.test/avatars/ada.png",
  imageSrcset: undefined,
  href: "/people/member-1",
  role: "member",
  subtitle: null,
  timeZone: null,
};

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
vi.mock("@reintersect/ui/video-player", () => ({
  findActiveCue: vi.fn(),
  loadMediaElements: vi.fn(async () => undefined),
  probeVideoFile: vi.fn(),
  VideoController: class MockVideoController {},
  VideoPauseOverlay: vi.fn(),
  VideoReactionMarkers: vi.fn(),
  VideoSurface: vi.fn(),
  VideoTranscriptPanel: vi.fn(),
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));
vi.mock("./MentionShell.svelte", () => import("./MentionShell.test.svelte"));

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (data: PersonMentionData) => {
  const component = mount(PersonMention, {
    target: document.body,
    props: {
      data: mentionDataStub({ usePerson: () => settledQuery(data) }),
      id: "member-1",
      label: "Ada",
      serializedType: "person",
    },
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

describe("PersonMention", () => {
  it("feeds the adapter's srcset rung into the chip and the hover card avatars", () => {
    const srcset = "https://apollo.test/avatars/ada.png__v/w64.webp 64w";

    render({ ...person, imageSrcset: srcset });

    const chipAvatar = document.querySelector<HTMLImageElement>(".mention-chip img");
    const cardAvatar = document.querySelector<HTMLImageElement>("[role='dialog'] img");

    expect(chipAvatar?.getAttribute("srcset")).toBe(srcset);
    expect(chipAvatar?.getAttribute("sizes")).toBe("14px");
    expect(cardAvatar?.getAttribute("src")).toBe("https://apollo.test/avatars/ada.png");
    expect(cardAvatar?.getAttribute("srcset")).toBe(srcset);
    expect(cardAvatar?.getAttribute("sizes")).toBe("36px");
  });

  it("keeps the plain image when the adapter has no srcset", () => {
    render(person);

    const cardAvatar = document.querySelector<HTMLImageElement>("[role='dialog'] img");

    expect(cardAvatar?.getAttribute("src")).toBe("https://apollo.test/avatars/ada.png");
    expect(cardAvatar?.hasAttribute("srcset")).toBe(false);
  });

  it("links the chip to the adapter's destination", () => {
    render(person);

    expect(document.querySelector(".mention-chip")?.getAttribute("href")).toBe("/people/member-1");
  });
});
