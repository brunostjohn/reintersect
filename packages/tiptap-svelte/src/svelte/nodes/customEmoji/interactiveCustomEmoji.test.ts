// @vitest-environment jsdom

import type {
  CustomEmojiAdapter,
  CustomEmojiAdderData,
  CustomEmojiCircleData,
  CustomEmojiDataAdapter,
  CustomEmojiRecord,
} from "./adapter.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import InteractiveCustomEmoji from "./InteractiveCustomEmoji.svelte";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/customEmojiImage", async () => ({
  CustomEmojiImage: (await import("./CustomEmojiImageStub.test.svelte")).default,
}));
vi.mock("./CustomEmojiHoverShell.svelte", () => import("./CustomEmojiHoverShellStub.test.svelte"));
vi.mock("./CustomEmojiCard.svelte", () => import("./CustomEmojiCardStub.test.svelte"));

const PARTY: CustomEmojiRecord = {
  id: "emoji-party",
  name: "party-parrot",
  aliases: [],
  teamId: "team-design",
  src: "https://cdn.test/emoji/party.webp",
  srcset: undefined,
  animated: true,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: "member-ada",
  createdAt: 1_758_000_000_000,
  deletedAt: null,
};

const records: CustomEmojiAdapter = {
  loading: false,
  all: [PARTY],
  offered: [PARTY],
  byId: (id) => (id === PARTY.id ? PARTY : undefined),
  byName: (name) => (name === PARTY.name ? PARTY : undefined),
  sourceOf: () => ({ kind: "circle", teamId: "team-design", name: "Stale name", emoji: null }),
  manageHref: () => undefined,
  imageResolver: () => undefined,
};

const adder: CustomEmojiAdderData = {
  id: "member-ada",
  user: { name: "Ada Lovelace", imageUrl: "https://cdn.test/ada.png", imageSrcset: undefined },
};

const circle: CustomEmojiCircleData = { name: "Design systems", emoji: "🎨" };

const adderArgs = vi.fn<Parameters<CustomEmojiDataAdapter["useAdder"]>[0]>();

const staticData: CustomEmojiDataAdapter = {
  useAdder: (args) => {
    adderArgs.mockImplementation(args);

    return settledQuery(adder);
  },
  useCircle: () => settledQuery(circle),
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (data?: CustomEmojiDataAdapter) => {
  const context = new Map<unknown, unknown>([
    [Symbol.for("@reintersect/tiptap/custom-emoji-adapter"), records],
    ...(data ? [[Symbol.for("@reintersect/tiptap/custom-emoji-data-adapter"), data] as const] : []),
  ]);
  const component = mount(InteractiveCustomEmoji, {
    target: document.body,
    props: { id: PARTY.id, name: PARTY.name },
    context,
  });
  mounted.push(component);
  flushSync();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  adderArgs.mockReset();
});

describe("InteractiveCustomEmoji data adapter", () => {
  it("renders the adder and live circle from a static adapter without any Zero provider", () => {
    render(staticData);

    expect(document.querySelector("img")?.getAttribute("src")).toBe(PARTY.src);
    expect(adderArgs()).toBeUndefined();

    document.querySelector("[data-type='customEmoji']")?.dispatchEvent(new Event("pointerenter"));
    flushSync();

    const card = document.querySelector<HTMLElement>("output");

    expect(adderArgs()).toEqual({ memberId: "member-ada" });
    expect(card?.dataset.addedBy).toBe("Ada Lovelace");
    expect(card?.dataset.addedByImage).toBe("https://cdn.test/ada.png");
    expect(card?.dataset.source).toBe("Design systems");
  });

  it("still renders the emoji and its record source without a data adapter", () => {
    render();

    const card = document.querySelector<HTMLElement>("output");

    expect(document.querySelector("img")?.getAttribute("src")).toBe(PARTY.src);
    expect(card?.dataset.source).toBe("Stale name");
    expect(card?.dataset.addedBy).toBeUndefined();
  });
});
