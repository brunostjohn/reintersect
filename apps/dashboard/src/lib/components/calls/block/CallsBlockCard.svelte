<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import CallCard from "./CallCard.svelte";

  const props: Omit<ComponentProps<typeof CallCard>, "recapDeleterName"> = $props();

  const deleter = useZeroQuery(() => {
    const memberId = props.cardState === "ended_recap_deleted" ? props.call.recapDeletedById : null;

    return memberId ? queries.people.person({ memberId }) : undefined;
  });
  const deleterUser = $derived(deleter.current?.user);
  const recapDeleterName = $derived(
    deleterUser ? deleterUser.firstName || userDisplayName(deleterUser) : undefined,
  );
</script>

<CallCard {...props} {recapDeleterName} />
