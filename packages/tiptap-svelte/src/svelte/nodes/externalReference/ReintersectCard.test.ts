// @vitest-environment jsdom

import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReintersectCard from "./ReintersectCard.svelte";

const { readQuery } = vi.hoisted(() => ({
  readQuery:
    vi.fn<
      (getQuery: () => unknown) => {
        current: unknown;
        error: undefined;
        notFound: boolean;
      }
    >(),
}));

vi.mock("#svelte/editor/extensions.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getSvelteExtensions: () => [StarterKit] };
});
vi.mock("@reintersect/zero-svelte", () => ({ useZeroQuery: readQuery }));
vi.mock("@reintersect/ui", async () => {
  const { referenceUiStub } = await import(
    "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
  );

  return {
    ...(await referenceUiStub(() => false)),
    BlobatarAvatar: (await import("#svelte/nodes/mention/BlobatarAvatarStub.test.svelte")).default,
  };
});
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  readQuery.mockReset();
});

const CONVERSATION = "https://app.reintersect.com/circles/eng/conversation/post_1";

const restricted = (
  kind: "post" | "decision" | "agent",
  identifier: string,
  url: string,
): ReintersectReferenceDetails => ({
  provider: "reintersect",
  kind,
  access: "restricted",
  identifier,
  url,
  title: "Conversation",
  description: null,
});

const settle = (current: unknown) =>
  readQuery.mockImplementation((getQuery) => {
    const query = getQuery();

    return { current: query ? current : undefined, error: undefined, notFound: !current };
  });

const render = (reintersect: ReintersectReferenceDetails) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(ReintersectCard, { target, props: { reintersect } }));
  flushSync();

  return target;
};

describe("ReintersectCard", () => {
  it.each([
    [restricted("post", "post_1", CONVERSATION), "Private conversation"],
    [restricted("decision", "dec_1", `${CONVERSATION}#decision-dec_1`), "Private decision"],
    [
      restricted("agent", "conv_1", "https://app.reintersect.com/agents/conv_1"),
      "Private agent chat",
    ],
  ])("says the %s is private when the query settles empty", (details, label) => {
    settle(undefined);

    const target = render(details);

    expect(target.textContent?.trim()).toBe(label);
    expect(target.querySelector("a")).toBeNull();
  });

  it("links an accessible conversation by its path, never the stored origin", () => {
    settle({
      author: null,
      commentCount: 2,
      content: null,
      createdAt: 0,
      team: { emoji: "🧭", name: "Engineering", slug: "eng" },
      title: null,
    });

    const target = render({
      ...restricted("post", "post_1", "https://evil.example/circles/eng/conversation/post_1"),
    });
    const hrefs = [...target.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"));

    expect(hrefs).toContain("/circles/eng/conversation/post_1");
    expect(hrefs.every((href) => href === null || href.startsWith("/"))).toBe(true);
  });
});
