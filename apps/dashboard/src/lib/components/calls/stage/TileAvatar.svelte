<script lang="ts">
  import type { CallParticipantView } from "$lib/components/calls/types";
  import { BlobatarAvatar, cn, FacehashAvatar } from "@reintersect/ui";

  interface Props {
    participant: Pick<CallParticipantView, "identity" | "name" | "kind" | "memberId" | "image"> &
      Partial<Pick<CallParticipantView, "imageSrcset">>;
    sizes: string;
    class?: string;
  }

  const { participant, sizes, class: className }: Props = $props();

  const avatarId = $derived(participant.memberId ?? participant.identity);
  const member = $derived(participant.kind === "member");
</script>

{#if participant.kind === "agent"}
  <BlobatarAvatar
    id={participant.identity}
    name={participant.name}
    class={cn("size-16", className)}
  />
{:else}
  <FacehashAvatar
    id={avatarId}
    name={participant.name}
    imageUrl={member ? participant.image : null}
    srcset={member ? participant.imageSrcset : undefined}
    {sizes}
    class={cn("size-16", className)}
  />
{/if}
