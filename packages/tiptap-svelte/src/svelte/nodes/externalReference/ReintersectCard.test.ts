// @vitest-environment jsdom

import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { ReintersectFixtureData } from "./connectorRecordFixtures";
import type { ReintersectCallData, ReintersectMessageData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { fromStore, writable } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import ReintersectBlockBody from "#svelte/nodes/referenceBlock/bodies/ReintersectBlockBody.svelte";
import ReintersectBlockTitle from "#svelte/nodes/referenceBlock/bodies/ReintersectBlockTitle.svelte";
import { referenceDataContext, referenceFixtureData } from "./connectorRecordFixtures";
import { referenceDetailIdentity, referenceDetailLabel } from "./presentation";
import ReintersectCard from "./ReintersectCard.svelte";
import {
  FIXTURE_SELF_MEMBER_ID,
  REINTERSECT_CIRCLE,
  REINTERSECT_CIRCLE_DETAILS,
  REINTERSECT_PERSON,
  REINTERSECT_PERSON_DETAILS,
  REINTERSECT_STORY,
  REINTERSECT_STORY_DETAILS,
  REINTERSECT_STORY_MERGED,
  REINTERSECT_STORY_MOVED_TO,
} from "./reintersectTargetFixtures";
import StaticExternalReference from "./StaticExternalReference.svelte";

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

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const CONVERSATION = "https://app.reintersect.com/circles/eng/conversation/post_1";

const CALL = `${CONVERSATION}/call/call_1`;

const restricted = (
  kind: "post" | "decision" | "agent" | "call" | "message",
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

const MESSAGE_URL = "https://app.reintersect.com/circles/eng#chat-message_1";
const MESSAGE_DETAILS: ReintersectReferenceDetails = {
  ...restricted("message", "message_1", MESSAGE_URL),
  kind: "message",
  access: "full",
  title: "Cached secret message",
  circleId: "circle_1",
  circleName: "Cached secret circle",
  circleSlug: "eng",
  circleEmoji: null,
  authorMemberId: "member_1",
  authorName: "Cached secret author",
  createdAt: "2026-10-16T12:00:00.000Z",
};
const MESSAGE_DATA: ReintersectMessageData = {
  id: "message_1",
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Live message prose" }] }],
  },
  createdAt: Date.UTC(2026, 9, 16, 12),
  href: "/circles/eng#chat-message_1",
  circle: { name: "Engineering", emoji: "🧭", href: "/circles/eng" },
  author: {
    id: "actor_1",
    kind: "member",
    name: "Ada Lovelace",
    imageUrl: undefined,
    imageSrcset: undefined,
    href: "/people/member_1",
  },
};

const renderMessageSurfaces = (query: () => ReactiveQuery<ReintersectMessageData>) => {
  const target = document.createElement("div");
  const context = referenceDataContext({
    ...referenceFixtureData(() => ({ orgId: "workspace-1" })),
    useReintersectMessage: () => ({
      get current() {
        return query().current;
      },
      get status() {
        return query().status;
      },
      get stale() {
        return query().stale;
      },
      get error() {
        return query().error;
      },
      get details() {
        return query().details;
      },
    }),
  });

  document.body.append(target);
  mounted.push(
    mount(ReintersectCard, { target, context, props: { reintersect: MESSAGE_DETAILS } }),
    mount(ReintersectBlockTitle, {
      target,
      context,
      props: { details: MESSAGE_DETAILS, href: MESSAGE_URL, fallback: "Cached secret fallback" },
    }),
    mount(ReintersectBlockBody, {
      target,
      context,
      props: { details: MESSAGE_DETAILS, excerpt: undefined, now: 0 },
    }),
    mount(StaticExternalReference, {
      target,
      context,
      props: {
        provider: "reintersect",
        identifier: "message:message_1",
        url: MESSAGE_URL,
        title: "Cached secret chip",
        label: "Cached secret label",
      },
    }),
  );
  flushSync();

  return target;
};

describe("native message reference surfaces", () => {
  it("persists only a neutral label when resolved message details become node metadata", () => {
    expect(referenceDetailLabel(MESSAGE_DETAILS)).toBe("Message");
    expect(referenceDetailIdentity(MESSAGE_DETAILS)).toEqual({
      identifier: "message:message_1",
      url: MESSAGE_URL,
      title: "Message",
    });
  });

  it("shows a private message when a read-only host supplies no message query", () => {
    const { useReintersectMessage: _unsupported, ...adapter } = referenceFixtureData(() => ({
      orgId: "workspace-1",
    }));
    const target = document.createElement("div");

    document.body.append(target);
    mounted.push(
      mount(ReintersectCard, {
        target,
        context: referenceDataContext(adapter),
        props: { reintersect: MESSAGE_DETAILS },
      }),
    );
    flushSync();

    expect(target.textContent?.trim()).toBe("Private message");
    expect(target.querySelector("a")).toBeNull();
  });

  it("renders live prose, circle, actor and timestamp while retaining the chat permalink", () => {
    const target = renderMessageSurfaces(() => settledQuery(MESSAGE_DATA));
    const text = target.textContent ?? "";

    expect(text).toContain("Live message prose");
    expect(text).toContain("Engineering");
    expect(text).toContain("Ada Lovelace");
    expect(text).toContain("2h ago");
    expect(text).not.toContain("Cached secret");
    expect(
      target.querySelector(
        '[data-reintersect-message="message_1"] a[href="/circles/eng#chat-message_1"]',
      ),
    ).not.toBeNull();
    expect(
      target.querySelector('[data-type="externalReference"]')?.getAttribute("aria-label"),
    ).not.toContain("Cached secret");
  });

  it.each(["loading", "incomplete", "error", "notFound"] as const)(
    "never renders cached message prose, author or circle while the live query is %s",
    (status) => {
      const target = renderMessageSurfaces(() => ({
        ...settledQuery<ReintersectMessageData>(),
        status,
      }));

      expect(target.textContent).not.toContain("Cached secret");
      expect(target.textContent).not.toContain("Live message prose");
      expect(target.textContent).not.toContain("Ada Lovelace");
      expect(target.querySelector("[data-reintersect-message]")).toBeNull();
      if (status === "notFound") expect(target.textContent).toContain("Private message");
    },
  );

  it("keeps authorized partial data visible", () => {
    const target = renderMessageSurfaces(() => ({
      ...settledQuery(MESSAGE_DATA),
      status: "incomplete",
    }));

    expect(target.textContent).toContain("Live message prose");
    expect(target.textContent).not.toContain("Cached secret");
  });

  it("removes live message content when permission is revoked", () => {
    const state = writable<ReactiveQuery<ReintersectMessageData>>(settledQuery(MESSAGE_DATA));
    const query = fromStore(state);
    const target = renderMessageSurfaces(() => query.current);

    expect(target.textContent).toContain("Live message prose");
    flushSync(() => state.set(settledQuery()));

    expect(target.textContent).toContain("Private message");
    expect(target.textContent).not.toContain("Live message prose");
    expect(target.textContent).not.toContain("Ada Lovelace");
    expect(target.textContent).not.toContain("Engineering");
    expect(target.textContent).not.toContain("Cached secret");
  });

  it("does not show a previous message while a new identity is loading", () => {
    const target = renderMessageSurfaces(() =>
      settledQuery({ ...MESSAGE_DATA, id: "previous_message" }),
    );

    expect(target.textContent).not.toContain("Live message prose");
    expect(target.textContent).not.toContain("Ada Lovelace");
    expect(target.textContent).not.toContain("Cached secret");
  });
});

describe("ReintersectCard", () => {
  it.each([
    [restricted("post", "post_1", CONVERSATION), "Private conversation"],
    [restricted("decision", "dec_1", `${CONVERSATION}#decision-dec_1`), "Private decision"],
    [
      restricted("agent", "conv_1", "https://app.reintersect.com/agents/conv_1"),
      "Private agent chat",
    ],
    [restricted("call", "call_1", CALL), "Private call"],
    [
      restricted("message", "message_1", "https://app.reintersect.com/circles/eng#chat-message_1"),
      "Private message",
    ],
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

describe("story, person and circle cards", () => {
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

  it("shows a story's title, phase and where it stands and links the story", () => {
    const target = render(REINTERSECT_STORY_DETAILS, { story: REINTERSECT_STORY });

    expect(target.querySelector('a[href="/stories/story_pricing"]')?.textContent?.trim()).toBe(
      "🚀 Pricing launch",
    );
    expect(target.querySelector('[data-story-phase="doing"]')?.textContent?.trim()).toBe("Doing");
    expect(target.textContent).toContain("Seat pricing is agreed at $18");
  });

  it("shows and links the story a merged story moved into", () => {
    const target = render(REINTERSECT_STORY_DETAILS, {
      stories: [REINTERSECT_STORY_MERGED, REINTERSECT_STORY_MOVED_TO],
    });

    expect(target.querySelector('a[href="/stories/story_launch"]')?.textContent?.trim()).toBe(
      "🛫 Self-serve launch",
    );
    expect(target.querySelector('a[href="/stories/story_pricing"]')).toBeNull();
    expect(target.textContent).not.toContain("Private story");
  });

  it("shows a person like their mention card", () => {
    const target = render(REINTERSECT_PERSON_DETAILS, { people: [REINTERSECT_PERSON] });

    expect(target.textContent).toContain("Grace Hopper");
    expect(target.textContent).toContain("Compiler lead");
    expect(target.querySelector('a[href="/people/member-grace"]')).not.toBeNull();
  });

  it("doesn't link the viewer's own card", () => {
    const target = render(
      { ...REINTERSECT_PERSON_DETAILS, identifier: FIXTURE_SELF_MEMBER_ID },
      { people: [{ ...REINTERSECT_PERSON, id: FIXTURE_SELF_MEMBER_ID }] },
    );

    expect(target.textContent).toContain("Grace Hopper");
    expect(target.querySelector("a")).toBeNull();
  });

  it("shows a circle like its mention card", () => {
    const target = render(REINTERSECT_CIRCLE_DETAILS, { circle: REINTERSECT_CIRCLE });

    expect(target.textContent).toContain("Engineering");
    expect(target.textContent).toContain("Where the platform team plans and ships.");
    expect(target.querySelector('a[href="/circles/eng"]')).not.toBeNull();
  });

  it.each([
    { details: REINTERSECT_STORY_DETAILS, label: "Private story" },
    { details: REINTERSECT_PERSON_DETAILS, label: "Person unavailable" },
    { details: REINTERSECT_CIRCLE_DETAILS, label: "Private circle" },
  ])("says $label without showing what it is", ({ details, label }) => {
    const target = render(details);

    expect(target.textContent?.trim()).toBe(label);
    expect(target.textContent).not.toContain(details.title);
    expect(target.querySelector("a")).toBeNull();
  });
});
