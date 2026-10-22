<script module lang="ts">
  import type { ViewResources } from "@reintersect/connect-svelte/types";
  import type { PublicChatTurnSchema } from "@reintersect/effect/types/publicLink";
  import ViewerStoryFrame from "@reintersect/connect-svelte/components/ViewerStoryFrame";
  import { AARON, CONVERSATION } from "@reintersect/connect-svelte/fixtures";
  import { connectViewMentionKey } from "@reintersect/effect/schema/connectView";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array, Option } from "effect";
  import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
  import ChatMarkdown from "./ChatMarkdown.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const CHAT = PUBLIC_LINK_STORY_FIXTURES.chat.payload;

  const textParts = (turns: ReadonlyArray<typeof PublicChatTurnSchema.Encoded>) =>
    Array.flatMap(turns, (turn) =>
      turn._tag === "assistant"
        ? Array.filterMap(turn.parts, (part) =>
            part._tag === "text" ? Option.some(part.markdown) : Option.none(),
          )
        : [],
    );

  const [STALL_ANSWER = "", PULL_REQUEST_ANSWER = ""] = textParts(CHAT.turns);

  const [LONG_ANSWER = ""] = textParts(PUBLIC_LINK_STORY_FIXTURES.longChat.payload.turns);

  const PRIVATE_CIRCLE_ID = "circle_private";

  const MEDIA_ANSWER = [
    "Here are both captures side by side, and the repro clip:",
    "",
    "<Gallery>",
    '<Image assetId="filetrace" title="trace.png" alt="Trace of the stalled sweep" />',
    '<Image assetId="filegraph" title="lag-graph.png" alt="Replica lag before and after the patch" />',
    "</Gallery>",
    "",
    '<Video assetId="filerepro" />',
  ].join("\n");

  const LEFT_OUT_ANSWER = [
    "Some things in the original chat stay out of a public link.",
    "",
    '<Preview url="https://example.com/launch-plan" />',
    "",
    "<FileGallery>",
    '<FileDownload attachmentId="clx123" label="Report" />',
    "</FileGallery>",
    "",
    `The plan came from <Mention type="circle" id="${PRIVATE_CIRCLE_ID}" />, which isn't shared. A plain http source shows no pill. <Cite url="http://example.com/insecure" />`,
    "",
    "Links into the app, like [the rollout post](/circles/infra/conversation/rollout), read as plain text.",
  ].join("\n");

  const LEFT_OUT_RESOURCES: ViewResources = {
    ...CHAT.resources,
    mentions: {
      ...CHAT.resources.mentions,
      [connectViewMentionKey({ itemType: "circle", id: PRIVATE_CIRCLE_ID })]: {
        kind: "hidden",
        label: "a private circle",
      },
    },
  };

  const TABLE_ANSWER = [
    "Here's where each region stands after the patch:",
    "",
    "| Region | Status | What changed | Owner |",
    "| --- | --- | --- | --- |",
    "| eu-west | Recovered | Replica lag dropped from 40s to under a second once the sweep batched its deletes. | Aaron |",
    "| us-east | Watching | The retry ran clean, but `packages/workers/src/sweep/batchDeletes.ts` still logs a slow query on cold starts. | Priya |",
    "| ap-south | Pending | Waiting for the next maintenance window. | Aaron |",
    "",
    "Two ways to keep it from coming back:",
    "",
    "| Option | Tradeoff |",
    "| --- | --- |",
    "| Batch deletes | Keeps lag flat, but a failed batch retries the whole window. |",
    "| Throttle the sweep | Simple to ship, though the backlog grows during peak hours. |",
  ].join("\n");

  const PHOTO_PERSON_ID = "actor_photo";

  const MENTIONS_ANSWER = [
    `<Mention type="person" id="${AARON.id}" /> traced the stall, and <Mention type="person" id="${PHOTO_PERSON_ID}" /> confirmed it on eu-west.`,
    "",
    `The fix is tracked in <Mention type="conversation" id="${CONVERSATION.id}" />.`,
    "",
    `- <Mention type="person" id="${AARON.id}" /> owns the rollout`,
    `- <Mention type="person" id="${PHOTO_PERSON_ID}" /> reviews the runbook`,
    "",
    '<Callout variant="info" title="Who to ask">',
    `<Mention type="person" id="${PHOTO_PERSON_ID}" /> knows the replica setup best.`,
    "</Callout>",
    "",
    `> <Mention type="person" id="${AARON.id}" /> said the sweep is safe to retry.`,
  ].join("\n");

  const MENTION_RESOURCES: ViewResources = {
    ...CHAT.resources,
    mentions: {
      ...CHAT.resources.mentions,
      [connectViewMentionKey({ itemType: "person", id: PHOTO_PERSON_ID })]: {
        kind: "person",
        name: "Priya Raman",
        avatarUrl: "https://picsum.photos/seed/public-priya/96/96",
      },
    },
  };

  const { Story } = defineMeta({
    title: "Share/Public links/Chat markdown",
    component: ChatMarkdown,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" asChild>
  <ViewerStoryFrame resources={CHAT.resources}>
    <ChatMarkdown content={STALL_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Mentions" asChild>
  <ViewerStoryFrame resources={MENTION_RESOURCES}>
    <ChatMarkdown content={MENTIONS_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Short answer" asChild>
  <ViewerStoryFrame resources={CHAT.resources}>
    <ChatMarkdown content={PULL_REQUEST_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Long content" asChild>
  <ViewerStoryFrame>
    <ChatMarkdown content={LONG_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Images and video" asChild>
  <ViewerStoryFrame resources={CHAT.resources}>
    <ChatMarkdown content={MEDIA_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Left out of public links" asChild>
  <ViewerStoryFrame resources={LEFT_OUT_RESOURCES}>
    <ChatMarkdown content={LEFT_OUT_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Phone" asChild globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame resources={CHAT.resources}>
    <ChatMarkdown content={STALL_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Table" asChild>
  <ViewerStoryFrame>
    <ChatMarkdown content={TABLE_ANSWER} />
  </ViewerStoryFrame>
</Story>

<Story name="Table on a phone" asChild globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ChatMarkdown content={TABLE_ANSWER} />
  </ViewerStoryFrame>
</Story>
