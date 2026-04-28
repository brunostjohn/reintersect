<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { Facehash } from "@reintersect/facehash";
  import { Avatar, cn, Skeleton } from "@reintersect/ui";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    memberId?: string;
  }

  const { placeholderClass, imageClass, class: className, memberId = "" }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
  const initials = $derived(
    `${personQuery.current?.user?.firstName?.[0] ?? ""}${personQuery.current?.user?.lastName?.[0] ?? ""}`,
  );

  let imageLoadingStatus = $state<"loading" | "loaded" | "error">("loading");
  const showFacehash = $derived(
    personQuery.current !== undefined &&
      (!personQuery.current.user?.image || imageLoadingStatus === "error"),
  );
  const showRing = $derived(imageLoadingStatus === "loaded" || showFacehash);
</script>

<Avatar.Root
  class={cn(className, showRing && "ring-1 ring-black/10 dark:ring-white/15")}
  onLoadingStatusChange={(status) => {
    imageLoadingStatus = status;
  }}
>
  <Avatar.Image src={wrapApollo(personQuery.current?.user?.image)} class={imageClass} />
  <Avatar.Fallback class={cn("bg-transparent", placeholderClass)}>
    <StaggeredShow delay={100}>
      {#if showFacehash}
        <Facehash id={memberId} {initials} intensity3d={"medium"} size="100%" />
      {:else}
        <Skeleton class="size-full" />
      {/if}
    </StaggeredShow>
  </Avatar.Fallback>
</Avatar.Root>
