<script module lang="ts">
  import type { ViewerCall } from "$lib/workspaceBanner/viewerCallWire";
  import type { PublicLinkWire } from "./types";
  import { STORY_BACKEND_URL } from "@reintersect/connect-svelte/fixtures";
  import { m } from "@reintersect/copy/messages";
  import { PUBLIC_LINK_SEGMENTS, publicLinkPath } from "@reintersect/effect/schema/permalinkUrls";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { expect, within } from "storybook/test";
  import { viewerCallQueryKey } from "$lib/workspaceBanner/viewerCallQuery";
  import { NOT_A_MEMBER } from "$lib/workspaceBanner/viewerCallWire";
  import PublicLinkPage from "./PublicLinkPage.svelte";
  import { PUBLIC_STORY_STORY_FIXTURES } from "./publicStoryStoryFixture";

  const { story, noStands, untitled, long, runDropped, empty, media, agentRun, callQuotes, memos } =
    PUBLIC_STORY_STORY_FIXTURES;

  const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  const SHARE_ORIGIN = "https://shared.reintersect.com";

  const MEMBER: ViewerCall = {
    member: true,
    url: "https://app.reintersect.com/stories/story_mobile_launch",
    circle: { name: "Mobile app launch", emoji: "🚀" },
    workspace: null,
  };

  const viewerClient = (answer: ViewerCall) => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });

    client.setQueryData(viewerCallQueryKey({ surface: "link", token: TOKEN }), answer);

    return client;
  };

  const { Story } = defineMeta({
    title: "Share/Public link page, story",
    component: PublicLinkPage,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: {
            url: new URL(`${SHARE_ORIGIN}/${PUBLIC_LINK_SEGMENTS.story}/${TOKEN}`),
            params: { kind: PUBLIC_LINK_SEGMENTS.story, token: TOKEN },
          },
        },
      },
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
        pagePath={publicLinkPath({ kind: link.kind, token: TOKEN })}
      />
    </QueryClientProvider>
  </div>
{/snippet}

<Story
  name="Populated"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("public-story-header")).toBeVisible();
    await expect(canvas.getAllByTestId("public-story-region")).toHaveLength(2);
    await expect(canvas.getByTestId("public-story-run")).toBeVisible();
    await expect(canvas.getByTestId("public-story-agent-run")).toBeVisible();
    await expect(canvas.getAllByTestId("public-story-quote")).toHaveLength(2);
    await expect(canvas.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
  }}
>
  {@render screen(story)}
</Story>

<Story name="No where it stands" asChild>{@render screen(noStands)}</Story>

<Story
  name="Untitled"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent(
      m.stories_untitled(),
    );
  }}
>
  {@render screen(untitled)}
</Story>

<Story name="Long story" asChild>{@render screen(long)}</Story>

<Story
  name="Message run dropped"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("public-story-run")).toBeNull();
    await expect(canvas.getAllByTestId("public-story-region")).toHaveLength(2);
  }}
>
  {@render screen(runDropped)}
</Story>

<Story
  name="Nothing left to show"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("public-story-header")).toBeVisible();
    await expect(canvas.queryByTestId("public-story-document")).toBeNull();
  }}
>
  {@render screen(empty)}
</Story>

<Story name="Images, files and videos" asChild>{@render screen(media)}</Story>

<Story name="Agent chat run" asChild>{@render screen(agentRun)}</Story>

<Story
  name="Call and video quotes"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId("public-story-quote")).toHaveLength(4);
    await expect(canvasElement.querySelector("video, audio")).toBeNull();
  }}
>
  {@render screen(callQuotes)}
</Story>

<Story
  name="Voice memos"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId("public-story-memo")).toHaveLength(1);
    await expect(canvas.getAllByTestId("public-story-memo-turn")).toHaveLength(4);
    await expect(
      canvas.getByText(m.voice_memos_voice_probably({ name: "Sam Lee" })),
    ).toBeVisible();
    await expect(canvas.getByText("Voice memo (0:42)")).toBeVisible();
    await expect(canvasElement.querySelector("audio, video")).toBeNull();
  }}
>
  {@render screen(memos)}
</Story>

<Story name="Voice memos, phone 390" asChild globals={PHONE_390}>{@render screen(memos)}</Story>

<Story name="Voice memos, light mode" asChild parameters={LIGHT}>{@render screen(memos)}</Story>

<Story name="Member" asChild>{@render screen(story, MEMBER)}</Story>

<Story name="Phone 390" asChild globals={PHONE_390}>{@render screen(story)}</Story>

<Story name="Phone 390, long story" asChild globals={PHONE_390}>{@render screen(long)}</Story>

<Story name="Light mode" asChild parameters={LIGHT}>{@render screen(story)}</Story>

<Story name="Light mode, images, files and videos" asChild parameters={LIGHT}>
  {@render screen(media)}
</Story>
