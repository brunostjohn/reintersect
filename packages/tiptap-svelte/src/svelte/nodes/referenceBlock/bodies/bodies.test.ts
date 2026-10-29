// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { Component } from "svelte";
import type {
  ReferenceBlockBodyProps,
  ReferenceExcerpt,
} from "#svelte/nodes/externalReference/providers/types.ts";
import type {
  ReferenceDataAdapter,
  ReintersectPersonData,
  ReintersectPostData,
} from "#svelte/nodes/externalReference/types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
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
import {
  REINTERSECT_CIRCLE,
  REINTERSECT_CIRCLE_DETAILS,
  REINTERSECT_CIRCLE_EXTERNAL,
  REINTERSECT_CIRCLE_EXTERNAL_DETAILS,
  REINTERSECT_DANA,
  REINTERSECT_PERSON,
  REINTERSECT_PERSON_DETAILS,
  REINTERSECT_SAM,
  REINTERSECT_STORY,
  REINTERSECT_STORY_ARCHIVED,
  REINTERSECT_STORY_DETAILS,
  REINTERSECT_STORY_DISMISSED,
  REINTERSECT_STORY_MERGED,
  REINTERSECT_STORY_MOVED_TO,
  REINTERSECT_STORY_WAITING,
  REINTERSECT_STORY_WAITING_MIXED,
  REINTERSECT_STORY_WAITING_ON_YOU,
  REINTERSECT_STORY_WAITING_OUTSIDE,
  REINTERSECT_STORY_WAITING_PROBABLE,
} from "#svelte/nodes/externalReference/reintersectTargetFixtures.ts";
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

const renderWith = (
  Body: Component<ReferenceBlockBodyProps>,
  details: ExternalReferenceDetails,
  adapter: ReferenceDataAdapter,
  { excerpt, now = Date.now() }: Omit<RenderOptions, "reintersect"> = {},
) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(Body, {
      target,
      props: { details, excerpt, now },
      context: referenceDataContext(adapter),
    }),
  );
  flushSync();

  return target;
};

const render = (
  Body: Component<ReferenceBlockBodyProps>,
  details: ExternalReferenceDetails,
  { reintersect, ...options }: RenderOptions = {},
) =>
  renderWith(
    Body,
    details,
    referenceFixtureData(() => ({ orgId: "workspace-1", reintersect })),
    options,
  );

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

const withLoadingPeople = (reintersect: ReintersectFixtureData): ReferenceDataAdapter => ({
  ...referenceFixtureData(() => ({ orgId: "workspace-1", reintersect })),
  useReintersectPerson: () => ({ ...settledQuery<ReintersectPersonData>(), status: "loading" }),
});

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

describe("Reintersect story, person and circle bodies", () => {
  it("shows a story's phase, last activity and where it stands, never its title", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: { story: REINTERSECT_STORY },
    });

    expect(target.querySelector('[data-story-phase="doing"]')?.textContent?.trim()).toBe("Doing");
    expect(target.textContent).toContain("Last activity 2h ago");
    expect(target.textContent).toContain("Seat pricing is agreed at $18");
    expectNoFrameChrome(target, REINTERSECT_STORY_DETAILS);
  });

  it("names the person a story waits on once their read settles", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: { story: REINTERSECT_STORY_WAITING, people: [REINTERSECT_PERSON] },
    });

    expect(target.querySelector('[data-story-phase="waiting"]')?.textContent?.trim()).toBe(
      "Waiting on Grace and 1 other",
    );
  });

  it("leads with an outside person and marks them external", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: {
        story: REINTERSECT_STORY_WAITING_OUTSIDE,
        waitingPeople: [REINTERSECT_DANA, REINTERSECT_SAM],
      },
    });
    const phase = target.querySelector('[data-story-phase="waiting"]');

    expect(phase?.textContent).toContain("Waiting on Dana Whitfield and 1 other");
    expect(phase?.querySelector("[data-story-phase-external]")).not.toBeNull();
    expect(phase?.querySelector("[data-story-phase-probable]")).toBeNull();
  });

  it("marks a guessed outside person as probable", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: { story: REINTERSECT_STORY_WAITING_PROBABLE, waitingPeople: [REINTERSECT_SAM] },
    });
    const phase = target.querySelector('[data-story-phase="waiting"]');

    expect(phase?.textContent).toContain("Waiting on Sam Lee");
    expect(phase?.querySelector("[data-story-phase-probable]")).not.toBeNull();
  });

  it("holds the story body while its outside people are still loading", () => {
    const target = renderWith(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      ...referenceFixtureData(() => ({
        orgId: "workspace-1",
        reintersect: { story: REINTERSECT_STORY_WAITING_OUTSIDE },
      })),
      useReintersectStoryWaitingPeople: () => ({ ...settledQuery<never[]>(), status: "loading" }),
    });

    expect(target.querySelector("[data-reintersect-loading]")).not.toBeNull();
    expect(target.querySelector("[data-reintersect-story]")).toBeNull();
  });

  it("counts outside people beside the member it names, without marks", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: {
        story: REINTERSECT_STORY_WAITING_MIXED,
        people: [REINTERSECT_PERSON],
        waitingPeople: [REINTERSECT_DANA],
      },
    });
    const phase = target.querySelector('[data-story-phase="waiting"]');

    expect(phase?.textContent?.trim()).toBe("Waiting on Grace and 1 other");
    expect(phase?.querySelector("[data-story-phase-external]")).toBeNull();
  });

  it("says a story waits on the viewer", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: { story: REINTERSECT_STORY_WAITING_ON_YOU },
    });

    expect(target.querySelector("[data-story-phase]")?.textContent?.trim()).toBe("Waiting on you");
  });

  it("holds the story body while the waiting person is still loading", () => {
    const target = renderWith(
      ReintersectBlockBody,
      REINTERSECT_STORY_DETAILS,
      withLoadingPeople({ story: REINTERSECT_STORY_WAITING }),
    );

    expect(target.querySelector("[data-reintersect-loading]")).not.toBeNull();
    expect(target.querySelector("[data-reintersect-story]")).toBeNull();
    expect(target.textContent).not.toContain("Waiting");
  });

  it.each([
    { story: REINTERSECT_STORY_DISMISSED, state: "dismissed", label: "Dismissed" },
    { story: REINTERSECT_STORY_ARCHIVED, state: "archived", label: "Archived" },
  ])("marks a $state story instead of showing its phase", ({ story, state, label }) => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: { story },
    });

    expect(target.querySelector(`[data-story-lifecycle="${state}"]`)?.textContent?.trim()).toBe(
      label,
    );
    expect(target.querySelector("[data-story-phase]")).toBeNull();
  });

  it("shows a person's face and subtitle, never their name", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_PERSON_DETAILS, {
      reintersect: { people: [REINTERSECT_PERSON] },
    });

    expect(target.querySelector('[data-facehash-seed="member-grace"]')).not.toBeNull();
    expect(target.textContent).toContain("Compiler lead");
    expectNoFrameChrome(target, REINTERSECT_PERSON_DETAILS);
  });

  it("shows a circle's emoji, description and visibility, never its name", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_CIRCLE_DETAILS, {
      reintersect: { circle: REINTERSECT_CIRCLE },
    });

    expect(target.textContent).toContain("🧭");
    expect(target.textContent).toContain("Where the platform team plans and ships.");
    expect(
      target.querySelector('[data-reintersect-circle-visibility="private"]')?.textContent,
    ).toContain("Private");
    expect(target.querySelector("[data-reintersect-circle-external]")).toBeNull();
    expectNoFrameChrome(target, REINTERSECT_CIRCLE_DETAILS);
  });

  it("marks an external circle the way circle lists do", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_CIRCLE_EXTERNAL_DETAILS, {
      reintersect: { circle: REINTERSECT_CIRCLE_EXTERNAL },
    });

    expect(target.querySelector("[data-reintersect-circle-external]")?.textContent).toContain(
      "External circle",
    );
    expect(
      target.querySelector('[data-reintersect-circle-visibility="public"]')?.textContent,
    ).toContain("Public");
  });

  it.each([
    { details: REINTERSECT_STORY_DETAILS, label: "Private story", hidden: "Pricing launch" },
    { details: REINTERSECT_PERSON_DETAILS, label: "Person unavailable", hidden: "Grace Hopper" },
    { details: REINTERSECT_CIRCLE_DETAILS, label: "Private circle", hidden: "Engineering" },
  ])(
    "says $label and never shows the title when the reader can't see it",
    ({ details, label, hidden }) => {
      const body = render(ReintersectBlockBody, details);
      const title = renderTitle(details);

      expect(body.textContent?.trim()).toBe(label);
      expect(title.textContent?.trim()).toBe(label);
      expect(`${body.textContent}${title.textContent}`).not.toContain(hidden);
      expect(body.querySelector("a")).toBeNull();
      expect(title.querySelector("a")).toBeNull();
    },
  );

  it("follows a merged story to the story it moved into", () => {
    const reintersect = { stories: [REINTERSECT_STORY_MERGED, REINTERSECT_STORY_MOVED_TO] };
    const body = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, { reintersect });
    const title = renderTitle(REINTERSECT_STORY_DETAILS, reintersect);

    expect(
      body.querySelector("[data-reintersect-story]")?.getAttribute("data-reintersect-story"),
    ).toBe("story_launch");
    expect(body.textContent).toContain("Pricing now lives here");
    expect(body.textContent).not.toContain("Private story");
    expect(title.querySelector("a")?.textContent?.trim()).toBe("🛫 Self-serve launch");
    expect(title.querySelector("a")?.getAttribute("href")).toBe("/stories/story_launch");
  });

  it("holds a merged story on the skeleton until the story it moved into loads", () => {
    const target = renderWith(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      ...referenceFixtureData(() => ({
        orgId: "workspace-1",
        reintersect: { stories: [REINTERSECT_STORY_MERGED] },
      })),
      useReintersectStory: (args) => ({
        ...settledQuery(
          args()?.storyId === REINTERSECT_STORY_MERGED.id ? REINTERSECT_STORY_MERGED : undefined,
        ),
        status: args()?.storyId === REINTERSECT_STORY_MERGED.id ? "complete" : "loading",
      }),
    });

    expect(target.querySelector("[data-reintersect-loading]")).not.toBeNull();
    expect(target.textContent).not.toContain("Seat pricing");
    expect(target.textContent).not.toContain("Private story");
  });

  it("shows the restricted shape when the reader can't open the story it moved into", () => {
    const reintersect = { stories: [REINTERSECT_STORY_MERGED] };
    const body = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, { reintersect });
    const title = renderTitle(REINTERSECT_STORY_DETAILS, reintersect);

    expect(body.textContent?.trim()).toBe("Private story");
    expect(title.textContent?.trim()).toBe("Private story");
    expect(`${body.textContent}${title.textContent}`).not.toContain("Pricing launch");
    expect(title.querySelector("a")).toBeNull();
  });

  it("never shows another story while this one's identity is loading", () => {
    const target = render(ReintersectBlockBody, REINTERSECT_STORY_DETAILS, {
      reintersect: { story: { ...REINTERSECT_STORY, id: "story_previous" } },
    });

    expect(target.querySelector("[data-reintersect-story]")).toBeNull();
    expect(target.textContent).not.toContain("Seat pricing");
  });

  it.each([
    {
      details: REINTERSECT_STORY_DETAILS,
      data: { story: REINTERSECT_STORY },
      title: "🚀 Pricing launch",
    },
    {
      details: REINTERSECT_PERSON_DETAILS,
      data: { people: [REINTERSECT_PERSON] },
      title: "Grace Hopper",
    },
    {
      details: REINTERSECT_CIRCLE_DETAILS,
      data: { circle: REINTERSECT_CIRCLE },
      title: "Engineering",
    },
  ])("titles the block $title from live data", ({ details, data, title }) => {
    const target = renderTitle(details, data);

    expect(target.querySelector("a")?.textContent?.trim()).toBe(title);
    expect(target.querySelector("a")?.getAttribute("href")).toBe(details.url);
  });

  it("titles an untitled story with the neutral label", () => {
    const target = renderTitle(REINTERSECT_STORY_DETAILS, {
      story: { ...REINTERSECT_STORY, title: "  " },
    });

    expect(target.querySelector("a")?.textContent?.trim()).toBe("Story");
  });
});

describe("Reintersect story, person and circle identities", () => {
  it.each([
    { details: REINTERSECT_STORY_DETAILS, label: "🚀 Pricing launch", neutral: "Story" },
    { details: REINTERSECT_PERSON_DETAILS, label: "Grace Hopper", neutral: "Person" },
    { details: REINTERSECT_CIRCLE_DETAILS, label: "Engineering", neutral: "Circle" },
  ])(
    "labels $neutral details live but persists only the neutral label",
    ({ details, label, neutral }) => {
      const provider = referenceProviders.reintersect;

      expect(provider.detailLabel(details)).toBe(label);
      expect(provider.detailIdentity(details)).toEqual({
        identifier: `${details.kind}:${details.identifier}`,
        url: details.url,
        title: neutral,
      });
    },
  );
});

describe("ReintersectBlockTitle", () => {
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
