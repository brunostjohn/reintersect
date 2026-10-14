<script module lang="ts">
  import type { CirclePost } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import MessageBoardPostPreviewPlayground from "./MessageBoardPostPreviewPlayground.svelte";
  import {
    POST,
    POST_EVENT_ID,
    PREVIOUS_VISIT_ID,
    REPLY_EVENT_ID,
  } from "./messageBoardPostPreviewFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Post preview",
    parameters: { layout: "fullscreen" },
  });

  const paragraph = (text: string) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });

  const VIDEO_NODE = {
    type: "video",
    attrs: {
      id: "upload-story-video",
      title: "Onboarding walkthrough.mp4",
      size: 48_000_000,
      type: "video/mp4",
      durationMs: 83_000,
      aspectRatio: "16:9",
    },
  };

  const withContent = (content: readonly object[]) =>
    ({ ...POST, content: { type: "doc", content } }) as unknown as CirclePost;

  const VIDEO_POST = withContent([
    paragraph("Recorded the new onboarding flow so you can skim it before standup."),
    VIDEO_NODE,
    paragraph("The empty states still need copy before Friday."),
  ]);

  const VIDEO_ONLY_POST = withContent([VIDEO_NODE]);

  const SLACK_AVATAR =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2371717a'/%3E%3C/svg%3E";

  const SLACK_PEER_POST = {
    ...POST,
    authorId: "actor-aaron",
    author: {
      id: "actor-aaron",
      kind: "external",
      displayName: "Aaron Boodman",
      avatarUrl: SLACK_AVATAR,
      externalWorkspaceName: "Rocicorp",
      sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
    },
  } as unknown as CirclePost;

  const REINTERSECT_PEER_POST = {
    ...POST,
    authorId: "actor-wile",
    author: {
      id: "actor-wile",
      kind: "external",
      displayName: "Wile Coyote",
      sourcePeer: { kind: "reintersect", displayName: "Acme", avatarUrl: null },
    },
  } as unknown as CirclePost;

  const MEMBER_ROLE_POST = {
    ...POST,
    id: "post-preview-member-role",
    authorId: "actor-ada",
    author: {
      id: "actor-ada",
      kind: "member",
      member: {
        id: "member-story",
        subtitle: "Head of Product",
        user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null },
      },
    },
  } as unknown as CirclePost;

  const subtitleGap = (subtitle: Element) =>
    subtitle.getBoundingClientRect().top -
    (subtitle.previousElementSibling?.getBoundingClientRect().bottom ?? 0);

  const TWO_VIDEO_POST = withContent([
    VIDEO_NODE,
    {
      type: "video",
      attrs: {
        ...VIDEO_NODE.attrs,
        id: "upload-story-video-2",
        title: "Empty states pass.mov",
        type: "video/quicktime",
        durationMs: 214_000,
      },
    },
    paragraph("Both cuts are rough, the second one covers the empty states."),
  ]);
</script>

{#snippet preview(
  lastLookActivityId: string | null | undefined,
  post: CirclePost = POST,
  comparison?: CirclePost,
)}
  <MessageBoardPostPreviewPlayground {post} {comparison} {lastLookActivityId} />
{/snippet}

<Story
  name="Loading visit baseline"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).queryByText("New conversation")).not.toBeInTheDocument();
}}
>
  {@render preview(undefined)}
</Story>

<Story
  name="New post since previous visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New conversation")).toBeInTheDocument();
}}
>
  {@render preview(PREVIOUS_VISIT_ID)}
</Story>

<Story
  name="Already seen on previous visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).queryByText("New conversation")).not.toBeInTheDocument();
}}
>
  {@render preview(POST_EVENT_ID)}
</Story>

<Story
  name="First visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New conversation")).toBeInTheDocument();
}}
>
  {@render preview(null)}
</Story>

<Story
  name="New activity since previous visit"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New activity")).toBeInTheDocument();
}}
>
  {@render preview(POST_EVENT_ID, { ...POST, activity: POST.activity?.map((activity) => ({ ...activity, id: REPLY_EVENT_ID })) })}
</Story>

<Story name="Empty activity"> {@render preview(null, { ...POST, activity: [] })} </Story>

<Story name="Membership unavailable, baseline withheld"> {@render preview(undefined)} </Story>

<Story name="Video post"> {@render preview(POST_EVENT_ID, VIDEO_POST)} </Story>

<Story name="Video only post"> {@render preview(POST_EVENT_ID, VIDEO_ONLY_POST)} </Story>

<Story
  name="Post with two videos"
  play={async ({ canvasElement }) => {
  await expect(canvasElement.querySelectorAll('[data-type="video"]')).toHaveLength(2);
}}
>
  {@render preview(POST_EVENT_ID, TWO_VIDEO_POST)}
</Story>

<Story name="Unloaded author">
  {@render preview(POST_EVENT_ID, { ...POST, author: undefined })}
</Story>

<Story
  name="External author from a Slack peer"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByText("Rocicorp · Slack")).toBeInTheDocument();
  await expect(canvas.queryByText("From Slack")).not.toBeInTheDocument();
}}
>
  {@render preview(POST_EVENT_ID, SLACK_PEER_POST)}
</Story>

<Story
  name="External author from a Reintersect peer"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByText("Acme")).toBeInTheDocument();
  await expect(canvas.queryByText("From Acme")).not.toBeInTheDocument();
  await expect(canvas.getByText("WC")).toBeInTheDocument();
}}
>
  {@render preview(POST_EVENT_ID, REINTERSECT_PEER_POST)}
</Story>

<Story
  name="External subtitle spaced like a member role"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const role = canvas.getByText("Head of Product");
  const external = canvas.getByText("Rocicorp · Slack").parentElement ?? role;
  await expect(external.getBoundingClientRect().height).toBe(role.getBoundingClientRect().height);
  await expect(subtitleGap(external)).toBe(subtitleGap(role));
}}
>
  {@render preview(POST_EVENT_ID, MEMBER_ROLE_POST, SLACK_PEER_POST)}
</Story>
