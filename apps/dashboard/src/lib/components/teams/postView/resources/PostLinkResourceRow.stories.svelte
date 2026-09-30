<script module lang="ts">
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import PostLinkResourceRowPlayground from "./PostLinkResourceRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Post link row",
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          touch: { name: "Touch 390", type: "mobile", styles: { width: "390px", height: "844px" } },
        },
      },
    },
  });

  const touchViewport = { viewport: { value: "touch", isRotated: false } };

  const MENTIONS: PostLinkRowData = {
    circleEmoji: "🛠️",
    circleName: "Platform",
    direction: "mentions",
    fromPostId: "post-source",
    href: "/circles/platform/conversation/post-runbook",
    id: "link-mentions",
    kind: "mention",
    postId: "post-runbook",
    reason: null,
    score: 0,
    teamId: "team-platform",
    title: "Write the manual replica reset runbook before the next release",
    toPostId: "post-runbook",
  };

  const MENTIONED_IN: PostLinkRowData = {
    circleEmoji: "👩‍💻",
    circleName: "All Hands",
    direction: "mentionedIn",
    fromPostId: "post-planning",
    href: "/circles/all-hands/conversation/post-planning",
    id: "link-mentioned-in",
    kind: "mention",
    postId: "post-planning",
    reason: null,
    score: 0,
    teamId: "team-all-hands",
    title: "Summer planning: sequencing search, mentions, and notifications",
    toPostId: "post-source",
  };

  const RELATED: PostLinkRowData = {
    circleEmoji: "💸",
    circleName: "Billing",
    direction: "related",
    fromPostId: "post-source",
    href: "/circles/billing/conversation/post-dunning",
    id: "link-related",
    kind: "similar",
    postId: "post-dunning",
    reason: "Invoice dunning after the Klipy migration",
    score: 0.8,
    teamId: "team-billing",
    title: "Duplicate invoices after the Klipy migration",
    toPostId: "post-dunning",
  };

  const MEMORY: PostLinkRowData = {
    circleEmoji: "🎛️",
    circleName: "Design systems",
    direction: "related",
    fromPostId: "post-source",
    href: "/circles/design-systems/conversation/post-oncall",
    id: "link-memory",
    kind: "memory",
    postId: "post-oncall",
    reason: "Shares 2 memories",
    score: 0.6,
    teamId: "team-design-systems",
    title: "How we page the on-call engineer when the replica drifts",
    toPostId: "post-oncall",
  };
</script>

<Story name="Mentions">
  <PostLinkResourceRowPlayground rows={[MENTIONS]} />
</Story>

<Story name="Mentioned in">
  <PostLinkResourceRowPlayground rows={[MENTIONED_IN]} />
</Story>

<Story name="Related">
  <PostLinkResourceRowPlayground rows={[RELATED, MEMORY]} />
</Story>

<Story name="Every kind together">
  <PostLinkResourceRowPlayground rows={[MENTIONS, MENTIONED_IN, RELATED, MEMORY]} canManage />
</Story>

<Story name="Viewer cannot unlink">
  <PostLinkResourceRowPlayground rows={[MENTIONS, RELATED]} />
</Story>

<Story name="Touch" globals={touchViewport}>
  <PostLinkResourceRowPlayground rows={[MENTIONS, RELATED]} canManage />
</Story>

<Story
  name="Chip hovered"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surface = within(canvasElement.ownerDocument.body);

    await userEvent.hover(canvas.getAllByRole("button", { name: /Related/ })[0]);
    await expect(
      await surface.findByText("Invoice dunning after the Klipy migration", {}, { timeout: 3000 }),
    ).toBeVisible();
  }}
>
  <PostLinkResourceRowPlayground rows={[RELATED]} />
</Story>

<Story
  name="Unlink menu"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surface = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getAllByRole("button", { name: /actions/ })[0]);
    await expect(await surface.findByRole("menuitem", { name: "Unlink" })).toBeVisible();
  }}
>
  <PostLinkResourceRowPlayground rows={[RELATED]} canManage />
</Story>
