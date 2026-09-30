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

const CALL = `${CONVERSATION}/call/call_1`;

const restricted = (
  kind: "post" | "decision" | "agent" | "call",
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
    [restricted("call", "call_1", CALL), "Private call"],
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

  describe("a call", () => {
    const team = { emoji: "🧭", name: "Engineering", slug: "eng" };
    const ended = {
      id: "call_1",
      postId: "post_1",
      status: "ended",
      title: "Pricing review",
      startedAt: Date.UTC(2020, 2, 4, 10),
      scheduledFor: null,
      durationSeconds: 1500,
      summary: { headline: "Pricing ships Thursday" },
      liveHeadline: null,
      post: { title: null },
      team,
    };

    it("shows the kind, title, date, duration and headline and links the recap", () => {
      settle(ended);

      const target = render(restricted("call", "call_1", CALL));
      const text = target.textContent ?? "";

      expect(text).toContain("Call");
      expect(text).toContain("Engineering");
      expect(text).toContain("Pricing review");
      expect(text).toContain("Mar 4, 2020");
      expect(text).toContain("25m");
      expect(text).toContain("Pricing ships Thursday");
      expect(target.querySelector("a")?.getAttribute("href")).toBe(
        "/circles/eng/conversation/post_1/call/call_1/summary",
      );
    });

    it("says Live and links the room while the call runs", () => {
      settle({
        ...ended,
        status: "live",
        durationSeconds: null,
        summary: null,
        liveHeadline: "Talking through the rollout",
      });

      const target = render(restricted("call", "call_1", CALL));
      const text = target.textContent ?? "";

      expect(text).toContain("Live");
      expect(text).not.toContain("Mar 4, 2020");
      expect(text).toContain("Talking through the rollout");
      expect(target.querySelector("a")?.getAttribute("href")).toBe(
        "/circles/eng/conversation/post_1/call/call_1",
      );
    });

    it("falls back to the conversation title for an untitled call", () => {
      settle({
        ...ended,
        title: null,
        summary: null,
        post: {
          title: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Launch plan" }] }],
          },
        },
      });

      const target = render(restricted("call", "call_1", CALL));

      expect(target.textContent).toContain("Launch plan");
      expect(target.textContent).not.toContain("Pricing ships Thursday");
    });

    it("links the chat message an anchored reference lands on and says so", () => {
      settle({ ...ended, teamId: "team_1", transcriptVersion: 1 });

      const target = render(restricted("call", "call_1", `${CALL}/summary?pane=chat&message=m1`));

      expect(target.textContent).toContain("A message in the call chat");
      expect(target.querySelector("a")?.getAttribute("href")).toBe(
        "/circles/eng/conversation/post_1/call/call_1/summary?pane=chat&message=m1",
      );
    });

    it("names the moment a segment reference lands on once its time is known", () => {
      settle({ ...ended, teamId: "team_1", transcriptVersion: 1, startMs: 872_000 });

      const target = render(restricted("call", "call_1", `${CALL}/summary?segment=12`));

      expect(target.textContent).toContain("At 14:32 in the transcript");
      expect(target.querySelector("a")?.getAttribute("href")).toBe(
        "/circles/eng/conversation/post_1/call/call_1/summary?segment=12",
      );
    });

    it("draws no moment line for a reference to the whole recap", () => {
      settle({ ...ended, teamId: "team_1", transcriptVersion: 1, startMs: 872_000 });

      const target = render(restricted("call", "call_1", `${CALL}/summary`));

      expect(target.querySelector("[data-reintersect-call-anchor]")).toBeNull();
    });
  });
});
