<script lang="ts">
  import type Slack from "@lucide/svelte/icons/slack";
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { ComponentProps } from "svelte";
  import DiscordGlyph from "./DiscordGlyph.svelte";
  import SlackGlyph from "./SlackGlyph.svelte";

  interface Props extends ComponentProps<typeof Slack> {
    provider: ConnectChatProvider;
  }

  const { provider, ...rest }: Props = $props();
</script>

{#if provider === "discord"}
  <DiscordGlyph {...rest} />
{:else}
  <SlackGlyph {...rest} />
{/if}
