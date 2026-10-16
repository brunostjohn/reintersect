import { m } from "@reintersect/copy/messages";
import { composeStories, type composeStory } from "@storybook/sveltekit";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as connectPeerLogo from "#ConnectPeerLogo.stories.svelte";
import * as externalAuthorSubtitle from "#ExternalAuthorSubtitle.stories.svelte";
import * as inviteSentence from "#join/InviteSentence.stories.svelte";
import * as joinInvalid from "#join/JoinInvalid.stories.svelte";
import * as joinPage from "#join/JoinPage.stories.svelte";
import * as viewerChat from "#ViewerChat.stories.svelte";
import * as viewerChatCard from "#ViewerChatCard.stories.svelte";
import * as viewerChatConversation from "#ViewerChatConversation.stories.svelte";
import * as viewerChatDaySeparator from "#ViewerChatDaySeparator.stories.svelte";
import * as viewerChatMessage from "#ViewerChatMessage.stories.svelte";
import * as viewerChatRows from "#ViewerChatRows.stories.svelte";
import * as viewerConversation from "#ViewerConversation.stories.svelte";
import * as viewerDisconnectedBanner from "#ViewerDisconnectedBanner.stories.svelte";
import * as viewerIndex from "#ViewerIndex.stories.svelte";
import * as viewerInvalid from "#ViewerInvalid.stories.svelte";
import * as viewerShell from "#ViewerShell.stories.svelte";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));

type ComposedStory = ReturnType<typeof composeStory>;

const modules = {
  connectPeerLogo,
  externalAuthorSubtitle,
  viewerShell,
  viewerIndex,
  viewerConversation,
  viewerChat,
  viewerChatConversation,
  viewerChatMessage,
  viewerChatRows,
  viewerChatCard,
  viewerChatDaySeparator,
  viewerDisconnectedBanner,
  viewerInvalid,
  joinPage,
  joinInvalid,
  inviteSentence,
} as unknown as Record<string, Parameters<typeof composeStories>[0]>;

const composed = Object.fromEntries(
  Object.entries(modules).map(([name, stories]) => [name, composeStories(stories)]),
) as Record<string, Record<string, ComposedStory>>;
const cases = Object.entries(composed).flatMap(([group, stories]) =>
  Object.entries(stories).map(([name, story]) => ({ name: `${group}/${name}`, story })),
);

const ROCICORP_SUBTITLE = m.connect_authors_subtitle_slack({ workspace: "Rocicorp" });

const networkRequest = vi.fn((url: string) =>
  Promise.reject(new Error(`Unexpected story network request to ${url}`)),
);

const storyFetch = (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);

  return /\/file-preview\/fixtures\/|\/asset\/(file|image)\//.test(url)
    ? Promise.reject(new Error("Story file preview request"))
    : networkRequest(url);
};

const renderStory = async (story: ComposedStory) => {
  const view = render(story.Component, { props: story.props });
  await tick();

  return view;
};

beforeAll(() => {
  Element.prototype.scrollTo = () => undefined;
  Element.prototype.animate = () => ({ cancel: () => undefined }) as never;
});

beforeEach(() => {
  vi.stubGlobal("fetch", storyFetch);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  expect(networkRequest).not.toHaveBeenCalled();
});

describe("portable Connect stories", () => {
  it("extracts at least one story from every module", () => {
    for (const stories of Object.values(composed)) {
      expect(Object.keys(stories).length).toBeGreaterThan(0);
    }
  });

  it.each(cases)("renders $name", async ({ story }) => {
    await renderStory(story);
  });

  it("keeps the Connect logo fallback visible while its image loads and after failure", async () => {
    const { container } = await renderStory(composed.connectPeerLogo.BrokenImageFallsBack);
    const image = container.querySelector("img");

    expect(image).not.toBeNull();
    expect(image?.classList.contains("invisible")).toBe(true);
    image?.dispatchEvent(new Event("error"));
    await tick();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-face]")?.textContent?.trim()).toBe("RO");
  });

  it("renders viewer replies with the external author subtitle and the decision", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);

    const { container } = await renderStory(
      composed.viewerConversation.PopulatedWithExternalAndMemberAuthors,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "zero-cache stalls after a TTL eviction under load",
    );
    expect(screen.getByText(m.connect_viewer_reply_count({ count: 2 }))).not.toBeNull();
    expect(screen.getAllByText(ROCICORP_SUBTITLE)).toHaveLength(2);

    const memberReply = container.querySelector<HTMLElement>("#reply-reply_1");
    const externalReply = container.querySelector<HTMLElement>("#reply-reply_2");
    expect(memberReply).not.toBeNull();
    expect(externalReply).not.toBeNull();
    expect(within(memberReply as HTMLElement).getByText("Mara Quinn")).not.toBeNull();
    expect(within(memberReply as HTMLElement).queryByText(ROCICORP_SUBTITLE)).toBeNull();
    const reactions = within(memberReply as HTMLElement).getByRole("list", {
      name: m.connect_viewer_reactions_label(),
    });
    expect(
      within(reactions).getByLabelText(m.connect_viewer_reaction_label({ emoji: "👍", count: 2 })),
    ).not.toBeNull();
    expect(
      within(reactions).getByLabelText(m.connect_viewer_reaction_label({ emoji: "🎉", count: 1 })),
    ).not.toBeNull();
    expect(within(externalReply as HTMLElement).getByText("Aaron Boodman")).not.toBeNull();
    expect(within(externalReply as HTMLElement).getByText(ROCICORP_SUBTITLE)).not.toBeNull();
    expect(
      await within(externalReply as HTMLElement).findByText(
        "We'll ship the fix behind a flag in 0.25.1.",
      ),
    ).not.toBeNull();

    const decision = screen.getByRole("region", { name: m.connect_viewer_decision_title() });
    expect(
      within(decision).getByText("Ship the eviction fix in 0.25.1 behind a flag"),
    ).not.toBeNull();
    expect(container.querySelector("file[data-id='file_report']")).not.toBeNull();
  });

  it("renders no decision or reply count in the viewer before anyone replies", async () => {
    await renderStory(composed.viewerConversation.NoRepliesYet);

    expect(screen.queryByRole("region", { name: m.connect_viewer_decision_title() })).toBeNull();
    expect(screen.queryByText(/repl(y|ies)$/)).toBeNull();
  });
});
