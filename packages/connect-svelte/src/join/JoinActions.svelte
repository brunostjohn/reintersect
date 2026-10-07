<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { JoinPath } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import ChatPeerGlyph from "#ChatPeerGlyph.svelte";
  import { joinChatProviders } from "./joinCopy";

  interface Props {
    paths: ReadonlyArray<JoinPath>;
    reintersectHref: string;
    pending?: ConnectChatProvider | null;
    onadd: (provider: ConnectChatProvider) => void;
  }

  interface ChatAction {
    readonly add: () => string;
    readonly opening: () => string;
    readonly hint: () => string;
  }

  const { paths, reintersectHref, pending = null, onadd }: Props = $props();

  const SIGNAL_CLASS =
    "bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80";

  const CHAT_ACTIONS: Record<ConnectChatProvider, ChatAction> = {
    slack: {
      add: m.connect_join_add_to_slack,
      opening: m.connect_join_opening_slack,
      hint: m.connect_join_admin_approval,
    },
    discord: {
      add: m.connect_discord_join_add,
      opening: m.connect_discord_join_opening,
      hint: m.connect_discord_join_two_factor,
    },
  };

  const chatProviders = $derived(joinChatProviders(paths));
  const offersReintersect = $derived(paths.includes("reintersect"));
  const chatVariant = $derived(offersReintersect ? "outline" : "default");
  const chatClass = $derived(
    offersReintersect || chatProviders.length > 1 ? undefined : SIGNAL_CLASS,
  );
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
    {#if offersReintersect}
      <Button
        class={SIGNAL_CLASS}
        href={reintersectHref}
        data-testid="connect-join-use-reintersect"
      >
        <ReintersectMark />
        {m.connect_join_add_to_reintersect()}
      </Button>
    {/if}
    {#each chatProviders as provider (provider)}
      <Button
        variant={chatVariant}
        class={chatClass}
        disabled={pending !== null}
        onclick={() => onadd(provider)}
        data-testid={`connect-join-add-to-${provider}`}
      >
        {#if pending === provider}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
          {CHAT_ACTIONS[provider].opening()}
        {:else}
          <ChatPeerGlyph {provider} />
          {CHAT_ACTIONS[provider].add()}
        {/if}
      </Button>
    {/each}
  </div>
  {#if chatProviders.length > 0}
    <div class="flex flex-col gap-1">
      <p class="text-[13px] font-medium">{m.connect_join_footer()}</p>
      {#each chatProviders as provider (provider)}
        <p class="text-xs text-muted-foreground">{CHAT_ACTIONS[provider].hint()}</p>
      {/each}
    </div>
  {/if}
</div>
