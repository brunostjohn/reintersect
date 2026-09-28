// @vitest-environment jsdom

import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuoteInteractive from "./QuoteInteractive.svelte";

const { citation } = vi.hoisted(() => ({
  citation: vi.fn<() => { href: string | undefined; source: unknown }>(),
}));

vi.mock("#svelte/marks/provenance/useCitationSource.svelte.ts", () => ({
  useCitationSource: () => ({
    get current() {
      return {
        ...citation(),
        complete: true,
        contentType: "comments",
        label: null,
        navigationLabel: "Open reply",
      };
    },
  }),
}));
vi.mock("#svelte/nodes/mention/searchContext.ts", () => ({
  useMentionAdapter: () => ({ imageResolver: () => undefined }),
}));
vi.mock("@reintersect/ui", async () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  FacehashAvatar: (await import("#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"))
    .default,
  ReintersectMarkAvatar: (
    await import("#svelte/nodes/mention/cards/ReintersectMarkAvatarStub.test.svelte")
  ).default,
  Timestamp: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const QUOTED_TEXT = "Ship the reply composer on Friday";
const ANCHOR = { exact: QUOTED_TEXT, prefix: "", suffix: " once QA signs off.", start: 0 };
const REPLY_HREF = "/circles/eng/conversation/post-1?reply=reply-1";

const agentReply = {
  authorId: "reintersect",
  author: { id: "reintersect", kind: "agent" as const, member: null },
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: `${QUOTED_TEXT} once QA` }] }],
  },
  createdAt: 1_758_000_000_000,
  editedAt: null,
};

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  citation.mockReset();
});

const render = () => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(QuoteInteractive, {
      target,
      props: { source: { kind: "reply", id: "reply-1" }, anchor: ANCHOR },
    }),
  );
  flushSync();

  return target;
};

describe("QuoteInteractive with an agent author", () => {
  it("names the agent in plain text with its mark and no link", () => {
    citation.mockReturnValue({ href: undefined, source: agentReply });

    const target = render();

    expect(target.querySelector(".rei-quote-author")?.textContent).toBe(
      m.common_labels_reintersect(),
    );
    expect(target.querySelector('[data-testid="reintersect-mark-avatar"]')).not.toBeNull();
    expect(target.querySelector('[data-testid="facehash"]')).toBeNull();
    expect(target.querySelector("a")).toBeNull();
  });

  it("links only to the quoted reply, never to a profile", () => {
    citation.mockReturnValue({ href: REPLY_HREF, source: agentReply });

    const hrefs = [...render().querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"));

    expect(hrefs).toEqual([REPLY_HREF]);
  });
});
