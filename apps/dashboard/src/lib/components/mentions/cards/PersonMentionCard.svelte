<script lang="ts">
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { wrapApollo } from "$lib/utils";
  import MentionCardSkeleton from "./MentionCardSkeleton.svelte";

  interface Props {
    id: string;
    label: string;
  }

  const { id, label }: Props = $props();
  const auth = useAuthContext();
  const isSelf = $derived(id === auth.memberId);
  const isCurrentPerson = $derived(page.route.id === "/(app)/people/[id]" && page.params.id === id);
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: id }));
  const personName = $derived(
    [personQuery.current?.user?.firstName, personQuery.current?.user?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || label,
  );
  const imageUrl = $derived(wrapApollo(personQuery.current?.user?.image));
</script>

{#if personQuery.loading}
  <MentionCardSkeleton />
{:else if personQuery.current}
  <div class="space-y-3">
    <div class="flex items-center gap-3">
      <FacehashAvatar {id} name={personName} {imageUrl} class="size-9 shrink-0" />
      <div class="min-w-0">
        <p class="truncate text-sm font-semibold">{personName}</p>
        {#if personQuery.current.subtitle}
          <p class="text-muted-foreground truncate text-xs">{personQuery.current.subtitle}</p>
        {/if}
      </div>
    </div>
    {#if !(isSelf || isCurrentPerson)}
      <a
        href={`/people/${id}`}
        class="flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-brand-600 text-xs font-medium text-white transition-colors hover:bg-brand-700"
        ><MessageCircle class="size-3.5" />
        Message</a
      >
    {/if}
  </div>
{:else}
  <div class="space-y-1">
    <p class="text-sm font-semibold">Person unavailable</p>
    <p class="text-muted-foreground text-xs leading-relaxed">
      This person may have left the workspace or is no longer available.
    </p>
  </div>
{/if}
