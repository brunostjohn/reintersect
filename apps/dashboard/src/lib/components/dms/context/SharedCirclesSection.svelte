<script lang="ts">
  import type { ContextCircle } from "./types";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import ContextRow from "./ContextRow.svelte";
  import ContextSection from "./ContextSection.svelte";

  const CIRCLES_LIMIT = 5;

  interface Props {
    circles: ReadonlyArray<ContextCircle>;
  }

  const { circles }: Props = $props();
</script>

<ContextSection
  name="circles"
  label={m.dm_context_section_circles()}
  items={circles}
  key={({ id }) => id}
  limit={CIRCLES_LIMIT}
>
  {#snippet row(item)}
    <ContextRow href={item.href} title={item.name}>
      {#snippet leading()}
        {#if item.counterpart}
          <ConnectPeerLogo
            id={item.counterpart.id}
            organizationId={item.counterpart.organizationId}
            name={item.counterpart.displayName}
            avatarUrl={item.counterpart.avatarUrl}
            class="size-4"
            fallbackClass="text-[7px]"
          />
        {:else}
          <span class="text-[13px] leading-none" aria-hidden="true">{item.emoji}</span>
        {/if}
      {/snippet}
    </ContextRow>
  {/snippet}
</ContextSection>
