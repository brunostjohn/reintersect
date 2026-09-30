// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PersonMention from "./PersonMention.svelte";

const { person, readQuery, resolveSrcset } = vi.hoisted(() => ({
  person: {
    id: "member-1",
    role: "member",
    subtitle: null,
    timeZone: null,
    user: { name: "Ada", image: "avatars/ada.png", imageTransformedAt: 1_700_000_000_000 },
  },
  readQuery: vi.fn<() => { current: unknown; error: undefined; notFound: boolean }>(),
  resolveSrcset: vi.fn(
    (_source: { image?: string | null; imageTransformedAt?: number | Date | null }) =>
      undefined as string | undefined,
  ),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({ context: { memberId: "viewer" } }),
  useZeroQuery: readQuery,
}));
vi.mock("#svelte/navigation/useNavigationPrefetch.svelte.ts", () => ({
  useNavigationPrefetch: vi.fn(),
}));
vi.mock("@reintersect/ui", async () => {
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
});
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
vi.mock("./memoryFacts.svelte", () => ({
  useMentionMemoryFacts: () => ({ facts: [], noun: "", report: vi.fn() }),
}));
vi.mock("./searchContext", () => ({
  useMentionAdapter: () => ({
    imageResolver: (image?: string | null) => (image ? `https://apollo.test/${image}` : undefined),
    imageSrcsetResolver: resolveSrcset,
  }),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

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
  readQuery.mockReset();
  resolveSrcset.mockReset();
  readQuery
    .mockReturnValueOnce({ current: person, error: undefined, notFound: false })
    .mockReturnValue({ current: [], error: undefined, notFound: false });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("PersonMention", () => {
  it("feeds the adapter's srcset rung into the chip and the hover card avatars", () => {
    const srcset = "https://apollo.test/avatars/ada.png__v/w64.webp 64w";

    resolveSrcset.mockReturnValue(srcset);

    const component = mount(PersonMention, {
      target: document.body,
      props: { id: "member-1", label: "Ada", serializedType: "person" },
    });
    mounted.push(component);
    flushSync();

    const chipAvatar = document.querySelector<HTMLImageElement>(".mention-chip img");
    const cardAvatar = document.querySelector<HTMLImageElement>("[role='dialog'] img");

    expect(resolveSrcset).toHaveBeenCalledWith(person.user);
    expect(chipAvatar?.getAttribute("srcset")).toBe(srcset);
    expect(chipAvatar?.getAttribute("sizes")).toBe("14px");
    expect(cardAvatar?.getAttribute("src")).toBe("https://apollo.test/avatars/ada.png");
    expect(cardAvatar?.getAttribute("srcset")).toBe(srcset);
    expect(cardAvatar?.getAttribute("sizes")).toBe("36px");
  });

  it("keeps the plain image when the adapter has no srcset resolver output", () => {
    const component = mount(PersonMention, {
      target: document.body,
      props: { id: "member-1", label: "Ada", serializedType: "person" },
    });
    mounted.push(component);
    flushSync();

    const cardAvatar = document.querySelector<HTMLImageElement>("[role='dialog'] img");

    expect(cardAvatar?.getAttribute("src")).toBe("https://apollo.test/avatars/ada.png");
    expect(cardAvatar?.hasAttribute("srcset")).toBe(false);
  });
});
