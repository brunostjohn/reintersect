<script module lang="ts">
  import type { ViewerCall } from "$lib/workspaceBanner/viewerCallWire";
  import type { PublicLinkStateMetaOptions } from "./meta";
  import type { PublicLinkWire } from "./types";
  import { STORY_BACKEND_URL } from "@reintersect/connect-svelte/fixtures";
  import { m } from "@reintersect/copy/messages";
  import { publicLinkPath } from "@reintersect/effect/schema/permalinkUrls";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { resetMode, setMode } from "mode-watcher";
  import { expect, waitFor, within } from "storybook/test";
  import { viewerCallQueryKey } from "$lib/workspaceBanner/viewerCallQuery";
  import { NOT_A_MEMBER } from "$lib/workspaceBanner/viewerCallWire";
  import PublicLinkPage from "./PublicLinkPage.svelte";
  import PublicLinkStateView from "./PublicLinkStateView.svelte";
  import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";

  const {
    post,
    postWithoutReplies,
    longPost,
    postWithTables,
    decision,
    longDecision,
    passport,
    passportWithPeople,
  } = PUBLIC_LINK_STORY_FIXTURES;

  const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  const SHARE_ORIGIN = "https://shared.reintersect.com";

  const PERMALINK_REPLY_ID = "reply_long_10";

  const SHARED_BY_AUTHOR: PublicLinkWire = { ...post, sharer: post.payload.conversation.author };

  const MEMBER: ViewerCall = {
    member: true,
    url: "https://app.reintersect.com/circles/rocicorp/conversation/post_1",
    circle: { name: "Rocicorp", emoji: "🤝" },
    workspace: null,
  };

  const PASSPORT_MEMBER: ViewerCall = {
    member: true,
    url: "https://app.reintersect.com/",
    circle: { name: passport.link.title, emoji: "" },
    workspace: null,
  };

  const pagePathOf = (link: PublicLinkWire) => publicLinkPath({ kind: link.kind, token: TOKEN });

  const storyPage = (hash = "") => ({
    sveltekit_experimental: {
      state: {
        page: {
          url: new URL(`${SHARE_ORIGIN}/post/${TOKEN}${hash}`),
          params: { kind: "post", token: TOKEN },
        },
      },
    },
  });

  const PASSPORT_PAGE = {
    sveltekit_experimental: {
      state: {
        page: {
          url: new URL(`${SHARE_ORIGIN}/passport/${TOKEN}`),
          params: { kind: "passport", token: TOKEN },
        },
      },
    },
  };

  const passportTheme = (theme: "light" | "dark") => () => {
    setMode(theme);

    return resetMode;
  };

  const passportStage = (canvasElement: HTMLElement) =>
    waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="public-passport"] canvas')).not.toBeNull(),
    );

  const viewerClient = (answer: ViewerCall) => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });

    client.setQueryData(viewerCallQueryKey({ surface: "link", token: TOKEN }), answer);

    return client;
  };

  const { Story } = defineMeta({
    title: "Share/Public link page",
    component: PublicLinkPage,
    parameters: {
      layout: "fullscreen",
      ...storyPage(),
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet screen(link: PublicLinkWire, answer: ViewerCall = NOT_A_MEMBER)}
  {@const client = viewerClient(answer)}
  <div class="fixed inset-0 flex flex-col">
    <QueryClientProvider {client}>
      <PublicLinkPage
        {link}
        token={TOKEN}
        backendUrl={STORY_BACKEND_URL}
        pagePath={pagePathOf(link)}
      />
    </QueryClientProvider>
  </div>
{/snippet}

{#snippet stateScreen(state: PublicLinkStateMetaOptions["state"], status: number)}
  <div class="fixed inset-0 flex flex-col">
    <PublicLinkStateView {state} {status} shareOrigin={SHARE_ORIGIN} pagePath={pagePathOf(post)} />
  </div>
{/snippet}

<Story
  name="Post"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      post.payload.conversation.title,
    );
    await expect(canvas.getByRole("heading", { name: m.connect_viewer_activity() })).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-composer-slot")).toBeNull();
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
  }}
>
  {@render screen(post)}
</Story>

<Story
  name="Post, member"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("link", { name: new RegExp(m.public_links_viewer_member_note()) }),
    ).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-conversion-banner")).toBeNull();
  }}
>
  {@render screen(post, MEMBER)}
</Story>

<Story
  name="Post without replies"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: m.connect_viewer_activity() })).toBeNull();
  }}
>
  {@render screen(postWithoutReplies)}
</Story>

<Story
  name="Post shared by its author"
  asChild
  play={async ({ canvasElement }) => {
    const masthead = within(canvasElement).getByTestId("public-link-masthead");
    await expect(masthead).toHaveTextContent(m.public_links_viewer_shared_on({ date: "" }).trim());
    await expect(masthead).not.toHaveTextContent(post.payload.conversation.author.name);
  }}
>
  {@render screen(SHARED_BY_AUTHOR)}
</Story>

<Story name="Long post" asChild>{@render screen(longPost)}</Story>

<Story
  name="Long post, reply permalink"
  asChild
  parameters={storyPage(`#reply-${PERMALINK_REPLY_ID}`)}
  play={async ({ canvasElement }) => {
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector(`#reply-${PERMALINK_REPLY_ID}[data-permalink-target]`),
        ).not.toBeNull(),
      { timeout: 8000 },
    );
    await expect(within(canvasElement).queryByTestId("connect-viewer-reply-missing")).toBeNull();
  }}
>
  {@render screen(longPost)}
</Story>

<Story
  name="Decision"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      decision.payload.decision.title,
    );
    await expect(
      canvas.getByText(
        m.public_links_viewer_decision_from({ title: decision.payload.post.title }),
      ),
    ).toBeVisible();
  }}
>
  {@render screen(decision)}
</Story>

<Story name="Long decision" asChild>{@render screen(longDecision)}</Story>

<Story name="Missing" asChild>{@render stateScreen("Missing", 404)}</Story>

<Story name="Unavailable" asChild>{@render stateScreen("Unavailable", 503)}</Story>

<Story name="Phone 390, post" asChild globals={PHONE_390}>{@render screen(post)}</Story>

<Story name="Phone 390, long post" asChild globals={PHONE_390}> {@render screen(longPost)} </Story>

<Story name="Post with tables" asChild>{@render screen(postWithTables)}</Story>

<Story name="Phone 390, post with tables" asChild globals={PHONE_390}>
  {@render screen(postWithTables)}
</Story>

<Story name="Phone 390, decision" asChild globals={PHONE_390}>{@render screen(decision)}</Story>

<Story name="Phone 390, long decision" asChild globals={PHONE_390}>
  {@render screen(longDecision)}
</Story>

<Story name="Phone 390, missing" asChild globals={PHONE_390}>
  {@render stateScreen("Missing", 404)}
</Story>

<Story name="Light mode, post" asChild parameters={LIGHT}>{@render screen(post)}</Story>

<Story name="Light mode, decision" asChild parameters={LIGHT}> {@render screen(decision)} </Story>

<Story
  name="Passport"
  asChild
  parameters={PASSPORT_PAGE}
  beforeEach={passportTheme("dark")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await passportStage(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
    await expect(canvas.getByText(m.public_links_viewer_attribution())).toBeVisible();
    await expect(canvas.queryByTestId("public-link-masthead")).toBeNull();
  }}
>
  {@render screen(passport)}
</Story>

<Story
  name="Passport, people shown"
  asChild
  parameters={PASSPORT_PAGE}
  beforeEach={passportTheme("dark")}
  play={async ({ canvasElement }) => {
    await passportStage(canvasElement);
  }}
>
  {@render screen(passportWithPeople)}
</Story>

<Story
  name="Passport, member"
  asChild
  parameters={PASSPORT_PAGE}
  beforeEach={passportTheme("dark")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await passportStage(canvasElement);
    await expect(
      canvas.getByRole("link", { name: new RegExp(m.public_links_viewer_member_note()) }),
    ).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-conversion-banner")).toBeNull();
  }}
>
  {@render screen(passport, PASSPORT_MEMBER)}
</Story>

<Story
  name="Phone 390, passport"
  asChild
  globals={PHONE_390}
  parameters={PASSPORT_PAGE}
  beforeEach={passportTheme("dark")}
>
  {@render screen(passport)}
</Story>

<Story
  name="Phone 390, passport with people"
  asChild
  globals={PHONE_390}
  parameters={PASSPORT_PAGE}
  beforeEach={passportTheme("dark")}
>
  {@render screen(passportWithPeople)}
</Story>

<Story
  name="Light mode, passport"
  asChild
  parameters={{ ...LIGHT, ...PASSPORT_PAGE }}
  beforeEach={passportTheme("light")}
>
  {@render screen(passport)}
</Story>
