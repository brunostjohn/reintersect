<script lang="ts">
  import type { LinkShare } from "./linksModel";
  import { m } from "@reintersect/copy/messages";
  import { Timestamp } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import { linkJumpHref, linkJumpPanePostId } from "./linkActions";

  interface Props {
    id: string;
    shares: ReadonlyArray<LinkShare>;
    teamSlug: string;
    hrefFor: (postId: string) => string;
  }

  const { id, shares, teamSlug, hrefFor }: Props = $props();

  const interaction = useChatInteraction();
</script>

<ul
  {id}
  aria-label={m.circle_chat_views_files_link_shares_label()}
  class="relative z-10 ml-2.5 mt-2 flex flex-col border-l border-border/70 pl-5"
  data-link-shares=""
>
  {#each shares as share (share.id)}
    {@const href = linkJumpHref({ share, teamSlug, hrefFor })}
    {@const panePostId = linkJumpPanePostId(share)}

    <li class="flex h-8 min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
      <ActorAvatar
        identity={share.sharedBy.identity}
        sizes="16px"
        class="size-4 shrink-0 rounded-full"
      />
      <span class="min-w-0 truncate text-foreground/80">{share.sharedBy.name}</span>
      <span aria-hidden="true">·</span>
      <Timestamp
        size="xs"
        time={share.sharedAt}
        format="compact"
        live={false}
        class="shrink-0 text-xs tabular-nums sm:text-xs"
      />

      {#if href !== null}
        <a
          {href}
          data-sveltekit-noscroll
          data-sveltekit-preload-data={panePostId === null ? undefined : "off"}
          data-sveltekit-keepfocus
          aria-label={m.circle_chat_views_files_link_jump_to_share({ name: share.sharedBy.name })}
          class="ml-auto shrink-0 rounded-sm px-1 underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:py-2"
          data-link-share-jump=""
          {@attach panePostId === null ? undefined : interaction.paneIntent?.attach({ postId: panePostId })}
        >
          {m.circle_chat_views_files_link_jump()}
        </a>
      {/if}
    </li>
  {/each}
</ul>
