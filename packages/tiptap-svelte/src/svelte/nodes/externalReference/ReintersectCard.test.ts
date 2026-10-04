// @vitest-environment jsdom

import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
import type { ReintersectFixtureData } from "./connectorRecordFixtures";
import type { ReintersectCallData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { referenceDataContext, referenceFixtureData } from "./connectorRecordFixtures";
import ReintersectCard from "./ReintersectCard.svelte";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});
const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return {
      ...(await referenceUiStub(() => false)),
      BlobatarAvatar: (await import("#svelte/nodes/mention/BlobatarAvatarStub.test.svelte"))
        .default,
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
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
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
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

const render = (reintersect: ReintersectReferenceDetails, data?: ReintersectFixtureData) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(ReintersectCard, {
      target,
      props: { reintersect },
      context: referenceDataContext(
        referenceFixtureData(() => ({ orgId: "workspace-1", reintersect: data })),
      ),
    }),
  );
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
  ])("says the %s is private when the adapter settles empty", (details, label) => {
    const target = render(details);

    expect(target.textContent?.trim()).toBe(label);
    expect(target.querySelector("a")).toBeNull();
  });

  it("links an accessible conversation by the adapter's path, never the stored origin", () => {
    const target = render(
      restricted("post", "post_1", "https://evil.example/circles/eng/conversation/post_1"),
      {
        post: {
          id: "post_1",
          title: null,
          content: null,
          createdAt: 0,
          replyCount: 2,
          currentDecisionId: null,
          href: "/circles/eng/conversation/post_1",
          circle: { emoji: "🧭", name: "Engineering", href: "/circles/eng" },
          author: undefined,
        },
      },
    );
    const hrefs = [...target.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"));

    expect(hrefs).toContain("/circles/eng/conversation/post_1");
    expect(hrefs.every((href) => href === null || href.startsWith("/"))).toBe(true);
  });

  it("settles private instead of loading when the adapter has no read for the kind", () => {
    const target = document.createElement("div");
    const { useReintersectDecision: _unsupported, ...adapter } = referenceFixtureData(() => ({
      orgId: "workspace-1",
    }));

    document.body.append(target);
    mounted.push(
      mount(ReintersectCard, {
        target,
        props: { reintersect: restricted("decision", "dec_1", `${CONVERSATION}#decision-dec_1`) },
        context: referenceDataContext(adapter),
      }),
    );
    flushSync();

    expect(target.textContent?.trim()).toBe("Private decision");
  });

  it("settles a call private when the adapter has no call read, as in the shared viewer", () => {
    const target = document.createElement("div");
    const { useReintersectCall: _unsupported, ...adapter } = referenceFixtureData(() => ({
      orgId: "workspace-1",
    }));

    document.body.append(target);
    mounted.push(
      mount(ReintersectCard, {
        target,
        props: { reintersect: restricted("call", "call_1", CALL) },
        context: referenceDataContext(adapter),
      }),
    );
    flushSync();

    expect(target.textContent?.trim()).toBe("Private call");
  });

  describe("a call", () => {
    const ended: ReintersectCallData = {
      id: "call_1",
      postId: "post_1",
      teamId: "team_1",
      status: "ended",
      title: "Pricing review",
      postTitle: null,
      startedAt: Date.UTC(2020, 2, 4, 10),
      scheduledFor: null,
      durationSeconds: 1500,
      summary: { headline: "Pricing ships Thursday" },
      liveHeadline: null,
      recapTranscriptVersion: 1,
      href: "/circles/eng/conversation/post_1/call/call_1/summary",
      circle: { emoji: "🧭", name: "Engineering", href: "/circles/eng" },
    };

    it("shows the kind, title, date, duration and headline and links the adapter's href", () => {
      const target = render(restricted("call", "call_1", CALL), { call: ended });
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

    it("says Live while the call runs", () => {
      const target = render(restricted("call", "call_1", CALL), {
        call: {
          ...ended,
          status: "live",
          durationSeconds: null,
          summary: null,
          liveHeadline: "Talking through the rollout",
          href: "/circles/eng/conversation/post_1/call/call_1",
        },
      });
      const text = target.textContent ?? "";

      expect(text).toContain("Live");
      expect(text).not.toContain("Mar 4, 2020");
      expect(text).toContain("Talking through the rollout");
      expect(target.querySelector("a")?.getAttribute("href")).toBe(
        "/circles/eng/conversation/post_1/call/call_1",
      );
    });

    it("falls back to the conversation title for an untitled call", () => {
      const target = render(restricted("call", "call_1", CALL), {
        call: {
          ...ended,
          title: null,
          summary: null,
          postTitle: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Launch plan" }] }],
          },
        },
      });

      expect(target.textContent).toContain("Launch plan");
      expect(target.textContent).not.toContain("Pricing ships Thursday");
    });

    it("says an anchored reference lands on a chat message", () => {
      const target = render(restricted("call", "call_1", `${CALL}/summary?pane=chat&message=m1`), {
        call: ended,
      });

      expect(target.textContent).toContain("A message in the call chat");
    });

    it("names the moment a segment reference lands on once its time is known", () => {
      const target = render(restricted("call", "call_1", `${CALL}/summary?segment=12`), {
        call: ended,
        callMoment: { startMs: 872_000 },
      });

      expect(target.textContent).toContain("At 14:32 in the transcript");
    });

    it("draws no moment line until the moment read answers", () => {
      const target = render(restricted("call", "call_1", `${CALL}/summary?segment=12`), {
        call: ended,
      });

      expect(target.querySelector("[data-reintersect-call-anchor]")).toBeNull();
    });

    it("draws no moment line for a reference to the whole recap", () => {
      const target = render(restricted("call", "call_1", `${CALL}/summary`), {
        call: ended,
        callMoment: { startMs: 872_000 },
      });

      expect(target.querySelector("[data-reintersect-call-anchor]")).toBeNull();
    });
  });
});
