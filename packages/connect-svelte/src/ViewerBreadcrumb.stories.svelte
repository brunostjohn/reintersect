<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerBreadcrumb from "./ViewerBreadcrumb.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { ACTIVE_CIRCLE, CONVERSATION, LONG_NAME_CIRCLE, STORY_HREF } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Breadcrumb",
    component: ViewerBreadcrumb,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Loaded"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: /Acme/ })).toHaveAttribute("href", STORY_HREF);
    await expect(canvas.getByText(CONVERSATION.title)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Bring your team/ })).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerBreadcrumb circle={ACTIVE_CIRCLE} title={CONVERSATION.title} homeHref={STORY_HREF} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Loading">
  <ViewerStoryFrame>
    <ViewerBreadcrumb circle={undefined} title={undefined} homeHref={STORY_HREF} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Circle could not load"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "All conversations" })).toHaveAttribute(
      "href",
      STORY_HREF,
    );
  }}
>
  <ViewerStoryFrame>
    <ViewerBreadcrumb
      circle={undefined}
      circleFailed
      title={CONVERSATION.title}
      homeHref={STORY_HREF}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Conversation could not load">
  <ViewerStoryFrame>
    <ViewerBreadcrumb circle={ACTIVE_CIRCLE} title={null} homeHref={STORY_HREF} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Long names on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerBreadcrumb circle={LONG_NAME_CIRCLE} title={CONVERSATION.title} homeHref={STORY_HREF} />
  </ViewerStoryFrame>
</Story>
