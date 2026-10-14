<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { Timestamp } from "@reintersect/ui";
  import InternalReplyMarker from "$lib/components/connect/InternalReplyMarker.svelte";
  import {
    ActorChip,
    hoverCardMemberId,
    IdentityName,
    MEMBER_NAME_LINK_CLASS,
    MemberHoverCard,
  } from "$lib/components/identity";
  import NewReplyChip from "$lib/components/teams/postView/NewReplyChip.svelte";
  import EditedTimestamp from "$lib/components/ui/EditedTimestamp.svelte";

  interface Props {
    author: ActorIdentity;
    createdAt: number;
    editedAt?: number | null;
    internal: boolean;
    unread: boolean;
    live: boolean;
    indicators?: Snippet;
  }

  const { author, createdAt, editedAt, internal, unread, live, indicators }: Props = $props();
</script>

<div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
  <p
    class="break-words text-sm font-medium leading-none [@container_reply_(max-width:479px)]:text-[13px]"
  >
    <MemberHoverCard memberId={hoverCardMemberId(author)} {live} class={MEMBER_NAME_LINK_CLASS}>
      <IdentityName name={author.name} />
    </MemberHoverCard>
  </p>
  <ActorChip identity={author} size="row" />
  {#if author.kind === "external" && author.workspaceName !== null}
    <ExternalAuthorSubtitle
      workspaceName={author.workspaceName}
      peerKind={author.peerKind}
      size="row"
    />
  {/if}
  {#if internal}
    <InternalReplyMarker />
  {/if}
  <Timestamp time={createdAt} {live} class="[@container_reply_(max-width:479px)]:text-xs" />
  {#if editedAt}
    <EditedTimestamp {editedAt} {live} />
  {/if}
  {@render indicators?.()}
  <NewReplyChip {unread} />
</div>
