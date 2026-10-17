<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import MemberAvailability from "./MemberAvailability.svelte";

  interface Props {
    memberId: string;
    class?: string;
  }

  const { memberId, class: className }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
  const person = $derived(personQuery.current);
</script>

{#if person}
  <div
    class={cn("flex flex-col gap-1 text-xs leading-5", className)}
    data-member-card-details={memberId}
  >
    <MemberAvailability {memberId} status={memberPresence(person)} />
  </div>
{/if}
