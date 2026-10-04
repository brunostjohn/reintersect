// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { Component } from "svelte";
import type {
  ReferenceBlockBodyProps,
  ReferenceExcerpt,
} from "#svelte/nodes/externalReference/providers/types.ts";
import type { ReintersectPostData } from "#svelte/nodes/externalReference/types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LINEAR_CYCLE_DETAILS,
  LINEAR_PROJECT_DETAILS,
  REINTERSECT_AGENT_CHAT_DETAILS,
  REINTERSECT_CONVERSATION_DETAILS,
  REINTERSECT_DECISION_DETAILS,
  type ReintersectFixtureData,
  referenceDataContext,
  referenceFixtureData,
} from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import {
  GITHUB_STORY_FILE,
  GITHUB_STORY_ISSUE,
  GITHUB_STORY_JOB,
  GITHUB_STORY_PR,
  GITHUB_STORY_REPOSITORY,
  GITHUB_STORY_RUN,
} from "#svelte/nodes/externalReference/GithubStoryFixtures.ts";
import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
import { GRANOLA_STORY_NOTE } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
import { LINEAR_STORY_ISSUE } from "#svelte/nodes/externalReference/storyFixtures.ts";
import {
  GithubBlockBody,
  GranolaBlockBody,
  LinearBlockBody,
  ReintersectBlockBody,
  ReintersectBlockTitle,
} from "./index";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});
const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { blockUiStub } = await import("#svelte/nodes/referenceBlock/__test__/blockUiStub.ts");

    return blockUiStub();
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/relativeAge", async (importOriginal) => {
  const { relativeAge } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), relativeAge };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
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

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

interface RenderOptions {
  readonly excerpt?: ReferenceExcerpt;
  readonly now?: number;
  readonly reintersect?: ReintersectFixtureData;
}

const render = (
  Body: Component<ReferenceBlockBodyProps>,
  details: ExternalReferenceDetails,
  { excerpt, now = Date.now(), reintersect }: RenderOptions = {},
) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(Body, {
      target,
      props: { details, excerpt, now },
      context: referenceDataContext(
        referenceFixtureData(() => ({ orgId: "workspace-1", reintersect })),
      ),
    }),
  );
  flushSync();

  return target;
};

const expectNoFrameChrome = (target: HTMLElement, details: ExternalReferenceDetails) => {
  const title = referenceProviders[details.provider].detailLabel(details);

  expect(target.textContent).not.toContain(title);
  expect(target.textContent).not.toMatch(/Open (in|link)/u);
  expect(target.querySelector(`a[href="${details.url}"]`)).toBeNull();
};

const RETRY_BUDGET_POST: ReintersectPostData = {
  id: "post_1",
  title: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Retry budget" }] }],
  },
  content: null,
  createdAt: 0,
  replyCount: 2,
  currentDecisionId: null,
  href: "/circles/eng/conversation/post_1",
  circle: { emoji: "🧭", name: "Engineering", href: "/circles/eng" },
  author: {
    id: "member-ada",
    kind: "member",
    name: "Ada Lovelace",
    imageUrl: undefined,
    imageSrcset: undefined,
    href: "/people/member-ada",
  },
};

describe("provider registration", () => {
  it("gives every provider its block body", () => {
    expect(referenceProviders.github.Block).toBe(GithubBlockBody);
    expect(referenceProviders.linear.Block).toBe(LinearBlockBody);
    expect(referenceProviders.granola.Block).toBe(GranolaBlockBody);
    expect(referenceProviders.reintersect.Block).toBe(ReintersectBlockBody);
    expect(referenceProviders.reintersect.BlockTitle).toBe(ReintersectBlockTitle);
  });
});

describe("GithubBlockBody", () => {
  it("shows a pull request's labels, branches and change size", () => {
    const target = render(GithubBlockBody, GITHUB_STORY_PR);

    expect(target.textContent).toContain("mobile");
    expect(target.textContent?.replace(/\s+/gu, " ")).toContain("dev ← fix/mobile-header");
    expect(target.textContent).toContain("+312");
    expect(target.textContent).toContain("8 files");
    expect(target.textContent).not.toContain("octocat");
    expectNoFrameChrome(target, GITHUB_STORY_PR);
  });

  it("lists a run's jobs with its branch", () => {
    const target = render(GithubBlockBody, GITHUB_STORY_RUN);

    expect(target.querySelector('[aria-label="Jobs"]')).not.toBeNull();
    expect(target.textContent).toContain("Unit tests");
    expect(target.textContent).toContain("fix/mobile-header");
  });

  it("lists a job's steps", () => {
    const target = render(GithubBlockBody, GITHUB_STORY_JOB);

    expect(target.textContent).toContain("Checkout");
  });

  it("times a running step from the block's clock", () => {
    const startedAt = Date.parse("2026-09-25T10:00:00.000Z");
    const running = {
      ...GITHUB_STORY_JOB,
      status: "in_progress",
      conclusion: null,
      completedAt: null,
      durationMs: null,
      startedAt: new Date(startedAt).toISOString(),
      steps: [
        ...GITHUB_STORY_JOB.steps.slice(0, 2),
        {
          number: 3,
          name: "Run vitest",
          status: "in_progress",
          conclusion: null,
          durationMs: null,
        },
      ],
    };

    const target = render(GithubBlockBody, running, { now: startedAt + 63_000 });
    const step = Array.from(target.querySelectorAll("li")).at(-1);

    expect(step?.textContent).toContain("1m 0s");
  });

  it("shows an issue's labels and assignees", () => {
    const target = render(GithubBlockBody, GITHUB_STORY_ISSUE);

    expect(target.textContent).toContain("needs repro");
    expect(target.textContent).toContain("octocat, hubot");
    expectNoFrameChrome(target, GITHUB_STORY_ISSUE);
  });

  it("shows a repository's language and open pull requests", () => {
    const target = render(GithubBlockBody, GITHUB_STORY_REPOSITORY);

    expect(target.textContent).toContain("TypeScript");
    expect(target.textContent).toContain("12 open pull requests");
  });

  it("shows a file's path, language and size, never its content", () => {
    const target = render(GithubBlockBody, GITHUB_STORY_FILE);

    expect(target.textContent).toContain(GITHUB_STORY_FILE.path);
    expect(target.textContent).toContain("Svelte");
    expect(target.querySelector("pre, code")).toBeNull();
  });
});

describe("LinearBlockBody", () => {
  it("shows an issue's description and priority and leaves status and project to the state line", () => {
    const target = render(LinearBlockBody, LINEAR_STORY_ISSUE);

    expect(target.textContent).toContain("Preserve the draft and attachments");
    expect(target.textContent).toContain("High");
    expect(target.textContent).not.toContain("In Progress");
    expect(target.textContent).not.toContain("Mobile reliability");
    expectNoFrameChrome(target, LINEAR_STORY_ISSUE);
  });

  it("shows a project's progress and leaves the lead and target date to the frame", () => {
    const target = render(LinearBlockBody, LINEAR_PROJECT_DETAILS);

    expect(target.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("42");
    expect(target.textContent).not.toMatch(/Jordan Lee|Target|42%/u);
  });

  it("shows a cycle's progress and issue counts", () => {
    const target = render(LinearBlockBody, LINEAR_CYCLE_DETAILS);

    expect(target.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("60");
    expect(target.textContent).toContain("12 of 20 closed");
  });
});

describe("GranolaBlockBody", () => {
  it("drops the note's opening when the frame quotes the note", () => {
    const target = render(GranolaBlockBody, GRANOLA_STORY_NOTE, {
      excerpt: { text: "Mobile drafts land first.", source: "note" },
    });

    expect(target.textContent).not.toContain("Mobile drafts land first.");
    expect(target.textContent).not.toContain("Composer fix ships today");
    expect(target.textContent).toContain("Ada Lovelace");
    expectNoFrameChrome(target, GRANOLA_STORY_NOTE);
  });

  it("shows the note's opening, then attendees and the meeting length", () => {
    const target = render(GranolaBlockBody, GRANOLA_STORY_NOTE);

    expect(target.textContent).toContain("Composer fix ships today");
    expect(target.textContent).toContain("Ada Lovelace");
    expect(target.textContent).toContain("45m");
  });
});

describe("ReintersectBlockBody", () => {
  it.each([
    { details: REINTERSECT_CONVERSATION_DETAILS, label: "Private conversation" },
    { details: REINTERSECT_DECISION_DETAILS, label: "Private decision" },
    { details: REINTERSECT_AGENT_CHAT_DETAILS, label: "Private agent chat" },
  ])("says $label when the adapter settles empty", ({ details, label }) => {
    const target = render(ReintersectBlockBody, details);

    expect(target.textContent?.trim()).toBe(label);
    expect(target.querySelector("a")).toBeNull();
  });

  it("shows a conversation's circle, author and replies from the adapter", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_CONVERSATION_DETAILS, {
      reintersect: { post: RETRY_BUDGET_POST },
    });

    expect(target.textContent).toContain("Engineering");
    expect(target.textContent).toContain("Ada Lovelace");
    expect(target.textContent).toContain("2 replies");
    expectNoFrameChrome(target, REINTERSECT_CONVERSATION_DETAILS);
  });
});

describe("ReintersectBlockTitle", () => {
  const renderTitle = (details: ExternalReferenceDetails, reintersect?: ReintersectFixtureData) => {
    const target = document.createElement("div");
    document.body.append(target);
    mounted.push(
      mount(ReintersectBlockTitle, {
        target,
        props: { details, href: details.url ?? "", fallback: "Conversation" },
        context: referenceDataContext(
          referenceFixtureData(() => ({ orgId: "workspace-1", reintersect })),
        ),
      }),
    );
    flushSync();

    return target;
  };

  it("names a private conversation without linking through", () => {
    const target = renderTitle(REINTERSECT_CONVERSATION_DETAILS);

    expect(target.textContent?.trim()).toBe("Private conversation");
    expect(target.querySelector("a")).toBeNull();
  });

  it("titles the block with the conversation's own title from the adapter", () => {
    const target = renderTitle(REINTERSECT_CONVERSATION_DETAILS, { post: RETRY_BUDGET_POST });

    expect(target.querySelector("a")?.textContent?.trim()).toBe("Retry budget");
    expect(target.querySelector("a")?.getAttribute("href")).toBe(
      REINTERSECT_CONVERSATION_DETAILS.url,
    );
  });
});
