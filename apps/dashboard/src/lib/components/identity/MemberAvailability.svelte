<script lang="ts">
  import type { MemberStatusSource } from "$lib/presence/types";
  import TextReactionGlyph from "$lib/components/textReactions/TextReactionGlyph.svelte";
  import { usePresence } from "$lib/presence";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";
  import {
    DEFAULT_STATUS_EMOJI,
    describeStatusUntil,
    toStatusView,
  } from "$lib/presence/memberStatus";
  import PresenceGlyph from "$lib/presence/PresenceGlyph.svelte";
  import { MEMBER_PRESENCE_GLYPHS, MEMBER_PRESENCE_LABELS } from "./memberCard";

  interface Props {
    memberId: string;
    status: MemberStatusSource | null | undefined;
    withStatus?: boolean;
  }

  const { memberId, status, withStatus = true }: Props = $props();

  const presence = usePresence();
  const memberStatus = useMemberStatus(() => status);

  const memberPresence = $derived(presence?.presenceOf(memberId) ?? "offline");
  const displayed = $derived(memberStatus.displayed);
  const view = $derived(displayed ? toStatusView(displayed) : null);
  const statusUntil = $derived(describeStatusUntil(view?.until ?? null));
  const primary = $derived(view?.text || statusUntil);
  const secondary = $derived(view?.text ? statusUntil : null);
</script>

<p
  class="flex min-w-0 items-center gap-2 text-muted-foreground"
  data-member-presence={memberPresence}
>
  <span aria-hidden="true" class="flex size-4 shrink-0 items-center justify-center">
    <PresenceGlyph presence={MEMBER_PRESENCE_GLYPHS[memberPresence]} class="size-2.5" />
  </span>
  <span class="min-w-0 truncate">{MEMBER_PRESENCE_LABELS[memberPresence]}</span>
</p>

{#if withStatus && displayed && view}
  <div class="flex min-w-0 items-start gap-2" data-member-status={displayed.kind}>
    <span
      aria-hidden={primary ? "true" : undefined}
      class="flex h-5 w-4 shrink-0 items-center justify-center"
    >
      <TextReactionGlyph emoji={view.emoji ?? DEFAULT_STATUS_EMOJI} sizePx={15} />
    </span>
    {#if primary}
      <div class="min-w-0 flex-1">
        <p class="line-clamp-2 break-words text-foreground">{primary}</p>
        {#if secondary}
          <p class="text-xs leading-4 text-muted-foreground">{secondary}</p>
        {/if}
      </div>
    {/if}
  </div>
{/if}
