<script lang="ts">
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import { cn, Separator } from "@reintersect/ui";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { INTERNAL_REPLY_SURFACE_CLASS } from "$lib/components/connect/internalReplySurface";
  import { ActorAvatar } from "$lib/components/identity";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import ReplyMeta from "./ReplyMeta.svelte";

  interface StoryReply {
    id: string;
    author: ActorIdentity;
    text: string;
    internal: boolean;
    edited: boolean;
  }

  interface Props {
    thread?: "shared" | "internal";
    unread?: "none" | "all" | "compare";
    compact?: boolean;
  }

  const { thread = "shared", unread = "compare", compact = false }: Props = $props();

  setStoryZero(() => ({ current: undefined, details: COMPLETE }));

  const OPTIONS = { fallbackId: "member-unknown", teamSlug: "product" };
  const CREATED_AT = Date.UTC(2026, 8, 28, 14);
  const EDITED_AT = CREATED_AT + 20 * 60_000;

  const ADA = actorIdentity(
    {
      id: "member-ada",
      kind: "member",
      member: {
        id: "member-ada",
        subtitle: "Head of Product",
        user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace", image: null },
      },
    },
    OPTIONS,
  );
  const GRACE = actorIdentity(
    {
      id: "member-grace",
      kind: "member",
      member: {
        id: "member-grace",
        user: { name: "Grace Hopper", firstName: "Grace", lastName: "Hopper", image: null },
      },
    },
    OPTIONS,
  );
  const AARON = actorIdentity(
    {
      id: "actor-aaron",
      kind: "external",
      displayName: "Aaron Boodman",
      externalWorkspaceName: "Rocicorp",
      sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
    },
    OPTIONS,
  );
  const WILE = actorIdentity(
    {
      id: "actor-wile",
      kind: "external",
      displayName: "Wile Coyote",
      sourcePeer: { kind: "reintersect", displayName: "Acme", avatarUrl: null },
    },
    OPTIONS,
  );

  const SHARED_THREAD: readonly StoryReply[] = [
    {
      id: "reply-member",
      author: ADA,
      text: "Can we ship the seat-based plan to Rocicorp this week?",
      internal: false,
      edited: false,
    },
    {
      id: "reply-slack",
      author: AARON,
      text: "Works for us if the invoice lands before Friday.",
      internal: false,
      edited: false,
    },
    {
      id: "reply-reintersect",
      author: WILE,
      text: "Acme can pilot it alongside them.",
      internal: false,
      edited: true,
    },
    {
      id: "reply-internal",
      author: GRACE,
      text: "Let's hold the discount until they confirm the seat count.",
      internal: true,
      edited: false,
    },
  ];

  const INTERNAL_THREAD: readonly StoryReply[] = [
    {
      id: "internal-root",
      author: GRACE,
      text: "Before we answer Rocicorp: are we fine going below list price?",
      internal: true,
      edited: false,
    },
    {
      id: "internal-member",
      author: ADA,
      text: "Only for an annual commitment.",
      internal: true,
      edited: true,
    },
  ];

  const replies = $derived(thread === "shared" ? SHARED_THREAD : INTERNAL_THREAD);
  const columns = $derived(unread === "compare" ? [false, true] : [unread === "all"]);
</script>

{#snippet threadCard(unreadRows: boolean)}
  <div class="flex min-w-0 flex-1 flex-col">
    {#each replies as reply, index (reply.id)}
      <div
        class={cn(
          "flex flex-col border-x bg-muted/50",
          index === 0 && "rounded-t-3xl border-t",
          index === replies.length - 1 && "rounded-b-3xl border-b",
        )}
      >
        {#if index > 0}
          <Separator />
        {/if}
        <div class={cn("flex flex-col gap-2 py-4", reply.internal && INTERNAL_REPLY_SURFACE_CLASS)}>
          <div class="flex items-center gap-2 px-4">
            <ActorAvatar identity={reply.author} sizes="24px" class="size-6" />
            <ReplyMeta
              author={reply.author}
              createdAt={CREATED_AT}
              editedAt={reply.edited ? EDITED_AT : null}
              internal={reply.internal}
              unread={unreadRows}
              live={false}
            />
          </div>
          <p class={cn("text-base", index === 0 ? "px-4" : "pl-12 pr-4")}>{reply.text}</p>
        </div>
      </div>
    {/each}
  </div>
{/snippet}

<div
  class={cn(
    "flex gap-6 bg-background p-6 text-foreground",
    compact ? "w-[360px] flex-col px-2" : "max-w-5xl flex-col md:flex-row",
  )}
>
  {#each columns as unreadRows (unreadRows)}
    {@render threadCard(unreadRows)}
  {/each}
</div>
