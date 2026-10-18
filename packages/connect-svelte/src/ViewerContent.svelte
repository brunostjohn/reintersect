<script lang="ts">
  import type { ImageColumn } from "@reintersect/tiptap-svelte/adapters";
  import { setReferenceHost } from "@reintersect/tiptap-svelte/adapters";
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import TextReactionMarker from "@reintersect/tiptap-svelte/components/TextReactionMarker";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import { Array, Option, pipe, Record } from "effect";
  import ViewerTextReactionPopover from "./ViewerTextReactionPopover.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { viewerDocument } from "./viewerDocument";
  import { useViewerTextReactions } from "./viewerTextReactions.svelte";

  interface Props {
    itemId: string;
    content: unknown;
    fileIds: ReadonlyArray<string>;
    memoKey: string;
    type: "posts" | "comments";
    imageColumn: ImageColumn;
    class?: string;
  }

  const {
    itemId,
    content,
    fileIds,
    memoKey,
    type,
    imageColumn,
    class: className,
  }: Props = $props();

  const viewer = useViewerContent();
  const textReactions = useViewerTextReactions(() =>
    pipe(
      Option.fromNullable(viewer),
      Option.flatMap(({ resources }) => Record.get(resources.textReactions, itemId)),
      Option.getOrElse(() => []),
    ),
  );

  setReferenceHost(() =>
    viewer === undefined
      ? undefined
      : { postId: itemId, hostKey: itemId, contexts: () => viewer.referenceContexts },
  );

  const body = $derived(
    viewerDocument({
      content,
      hasFile: (fileId) => Array.contains(fileIds, fileId),
    }),
  );
</script>

<div class="relative">
  <MaybeStaticContent
    content={body}
    {memoKey}
    config={READ_ONLY_RICH_TEXT_CONFIG}
    {type}
    {imageColumn}
    class={className}
    data-testid="connect-viewer-content"
    data-anchor-kind={type === "posts" ? "post" : "reply"}
    data-anchor-id={itemId}
    {@attach textReactions.attachment}
  />
  <div class="pointer-events-none absolute inset-0" {@attach textReactions.markerLayer}>
    {#each textReactions.markers as { group, position } (group.key)}
      <TextReactionMarker
        {group}
        {position}
        active={textReactions.activeKey === group.key}
        onactivate={() => textReactions.toggle(group.key)}
      />
    {/each}
  </div>
  <ViewerTextReactionPopover reactions={textReactions} />
</div>
