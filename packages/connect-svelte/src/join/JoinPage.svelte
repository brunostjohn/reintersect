<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { Snippet } from "svelte";
  import type { JoinInvite } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import ChatPeerGlyph from "#ChatPeerGlyph.svelte";
  import InviteSentence from "./InviteSentence.svelte";
  import { joinCircleLabel, joinHeadline } from "./inviteSentence";
  import { joinChatProviders, joinIntro } from "./joinCopy";

  interface ChatColumn {
    readonly title: string;
    readonly items: ReadonlyArray<string>;
    readonly never: string;
  }

  interface Props {
    invite: JoinInvite | undefined;
    loadFailed?: boolean;
    notice?: string | undefined;
    actions: Snippet<[JoinInvite]>;
    onretry: () => void;
  }

  const { invite, loadFailed = false, notice, actions, onretry }: Props = $props();

  const CHAT_COLUMNS: Record<ConnectChatProvider, ChatColumn> = {
    slack: {
      title: m.connect_join_slack_column_title(),
      items: [
        m.connect_join_slack_reads_one_channel(),
        m.connect_join_slack_posts_replies(),
        m.connect_join_slack_one_reply(),
        m.connect_join_slack_decision_cards(),
      ],
      never: m.connect_join_slack_never(),
    },
    discord: {
      title: m.connect_discord_join_column_title(),
      items: [
        m.connect_discord_join_reads_one_channel(),
        m.connect_discord_join_posts_replies(),
        m.connect_discord_join_reacts(),
        m.connect_discord_join_decision_cards(),
      ],
      never: m.connect_discord_join_never(),
    },
  };
</script>

{#snippet columnSkeleton()}
  <div class="flex flex-col gap-3 rounded-xl border bg-background p-4">
    <Skeleton class="h-4 w-28" />
    <Skeleton class="h-3.5 w-full" />
    <Skeleton class="h-3.5 w-5/6" />
    <Skeleton class="h-3.5 w-4/6" />
  </div>
{/snippet}

{#snippet chatColumn(provider: ConnectChatProvider)}
  {@const column = CHAT_COLUMNS[provider]}
  <div class="flex flex-col gap-3 rounded-xl border bg-background p-4">
    <h2 class="flex items-center gap-2 text-sm font-medium">
      <ChatPeerGlyph {provider} class="size-4" />
      {column.title}
    </h2>
    <ul class="flex flex-col gap-2 text-[13px] text-muted-foreground">
      {#each column.items as item (item)}
        <li class="flex gap-2">
          <Check class="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
          {item}
        </li>
      {/each}
      <li class="flex gap-2">
        <EyeOff class="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
        {column.never}
      </li>
    </ul>
  </div>
{/snippet}

{#if invite}
  {@const chatProviders = joinChatProviders(invite.paths)}
  {@const reintersectItems = [
    m.connect_join_reintersect_conversations({ circle: joinCircleLabel(invite) }),
    m.connect_join_reintersect_on_record(),
    m.connect_join_reintersect_read_link(),
  ]}
  <section class="flex flex-col gap-8" data-testid="connect-join-page">
    <div class="flex flex-col gap-3">
      <h1
        class="text-balance break-words text-xl font-semibold leading-snug tracking-tight sm:text-2xl sm:leading-snug"
      >
        <InviteSentence sentence={joinHeadline(invite)} parties={invite} />
      </h1>
      <p class="text-pretty text-sm text-muted-foreground">{joinIntro(invite.paths)}</p>
    </div>

    {#if notice}
      <p role="status" class="rounded-md border bg-muted/40 px-3 py-2 text-[13px]">{notice}</p>
    {/if}

    <div class="grid gap-1 rounded-2xl bg-muted/50 p-1 sm:grid-cols-2">
      {#each chatProviders as provider (provider)}
        {@render chatColumn(provider)}
      {/each}
      <div
        class={[
          "flex flex-col gap-3 rounded-xl border bg-background p-4",
          chatProviders.length > 1 && "sm:col-span-2",
        ]}
      >
        <h2 class="flex items-center gap-2 text-sm font-medium">
          <ReintersectMark class="size-4" />
          {m.connect_join_reintersect_column_title()}
        </h2>
        <ul class="flex flex-col gap-2 text-[13px] text-muted-foreground">
          {#each reintersectItems as item (item)}
            <li class="flex gap-2">
              <Check class="mt-0.5 size-3.5 shrink-0 text-foreground" aria-hidden="true" />
              {item}
            </li>
          {/each}
        </ul>
      </div>
    </div>

    {@render actions(invite)}
  </section>
{:else if loadFailed}
  <section class="flex flex-col items-start gap-3" role="alert" data-testid="connect-join-failed">
    <p class="text-sm">{m.connect_join_load_failed()}</p>
    <Button variant="outline" onclick={onretry}>{m.common_actions_try_again()}</Button>
  </section>
{:else}
  <section class="flex flex-col gap-8" aria-busy="true" aria-label={m.connect_join_loading()}>
    <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-2">
        <Skeleton class="h-7 w-full max-w-xl" />
        <Skeleton class="h-7 w-2/3 max-w-md" />
      </div>
      <Skeleton class="h-4 w-full max-w-lg" />
    </div>
    <div class="grid gap-1 rounded-2xl bg-muted/50 p-1 sm:grid-cols-2">
      {@render columnSkeleton()}
      {@render columnSkeleton()}
    </div>
    <div class="flex flex-col gap-3 sm:flex-row">
      <Skeleton class="h-10 w-full rounded-md sm:w-48" />
      <Skeleton class="h-10 w-full rounded-md sm:w-36" />
    </div>
  </section>
{/if}
