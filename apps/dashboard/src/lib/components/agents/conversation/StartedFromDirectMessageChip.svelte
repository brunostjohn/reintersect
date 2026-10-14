<script lang="ts">
  import Bot from "@lucide/svelte/icons/bot";
  import CornerUpLeft from "@lucide/svelte/icons/corner-up-left";
  import { m } from "@reintersect/copy/messages";
  import { formatMessagePermalinkHash, personPath } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import { base } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    messageId: string;
  }

  const { messageId }: Props = $props();

  const auth = useAuthContext();
  const source = useZeroQuery(() => queries.people.messageWithPeople({ id: messageId }));

  const partner = $derived.by(() => {
    const message = source.current;

    if (message === undefined) return undefined;

    return message.fromMemberId === auth.memberId ? message.toMember : message.fromMember;
  });
  const name = $derived(partner?.id === auth.memberId ? "" : (partner?.user?.firstName ?? ""));
  const label = $derived(
    name === ""
      ? m.agents_conversation_started_from_dm_unnamed()
      : m.agents_conversation_started_from_dm({ name }),
  );
  const href = $derived(
    partner === undefined
      ? undefined
      : `${base}${personPath({ personId: partner.id })}${formatMessagePermalinkHash(messageId)}`,
  );

  const chipClass =
    "border-border/60 bg-background/60 text-muted-foreground inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur";
</script>

{#if href}
  <a
    {href}
    class="{chipClass} transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
    {...testIdProps("startedFromChip")}
  >
    <CornerUpLeft class="size-3 shrink-0" aria-hidden="true" />
    <span class="min-w-0 truncate">{label}</span>
  </a>
{:else}
  <span class={chipClass} {...testIdProps("startedFromChip")}>
    <Bot class="size-3 shrink-0" aria-hidden="true" />
    <span class="min-w-0 truncate">{label}</span>
  </span>
{/if}
