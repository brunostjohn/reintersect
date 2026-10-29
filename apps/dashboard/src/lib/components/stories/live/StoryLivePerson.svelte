<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { memberAuthor } from "$lib/components/circleChat/rowLabels";
  import { ActorAvatar, MemberHoverCard } from "$lib/components/identity";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    memberId: string;
    viewerId: string;
  }

  const { memberId, viewerId }: Props = $props();

  const query = useZeroQuery(() => queries.people.person({ memberId }));

  const member = $derived(query.current?.id === memberId ? query.current : undefined);
  const author = $derived(
    member === undefined ? undefined : memberAuthor(member, { memberId, viewerId }),
  );

  useStoryDocumentReady({
    key: "live-person",
    ready: () => member !== undefined || query.complete || query.error !== undefined,
  });
</script>

{#if author}
  <MemberHoverCard
    {memberId}
    class="flex h-8 min-w-0 max-w-full items-center gap-2 rounded-full py-1 pe-3 ps-1 text-[13px] font-medium leading-5 text-foreground transition-colors hover:bg-muted/60 focus-visible:bg-muted/60"
  >
    <span class="contents" data-story-live-row="person">
      <ActorAvatar identity={author.identity} sizes="24px" class="size-6 shrink-0" />
      <span class="min-w-0 truncate">{author.name}</span>
    </span>
  </MemberHoverCard>
{:else if !(query.complete || query.error !== undefined)}
  <span class="flex h-8 items-center gap-2 py-1 pe-3 ps-1" aria-hidden="true">
    <Skeleton class="size-6 rounded-full" />
    <Skeleton class="h-3 w-20" />
  </span>
{/if}
