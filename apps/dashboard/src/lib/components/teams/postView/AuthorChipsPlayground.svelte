<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { ActorIdentity, ActorSource } from "$lib/identity/actorIdentity";
  import { cn, Separator } from "@reintersect/ui";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { INTERNAL_REPLY_SURFACE_CLASS } from "$lib/components/connect/internalReplySurface";
  import { ActorAvatar } from "$lib/components/identity";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import Author from "./Author.svelte";
  import ReplyMeta from "./ReplyMeta.svelte";

  type StoryPost = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  interface StoryReply {
    id: string;
    author: ActorIdentity;
    internal: boolean;
    unread: boolean;
    edited: boolean;
  }

  interface Props {
    compact?: boolean;
  }

  const { compact = false }: Props = $props();

  setStoryZero(() => ({ current: undefined, details: COMPLETE }));

  const TEAM_SLUG = "product";
  const OPTIONS = { fallbackId: "member-unknown", teamSlug: TEAM_SLUG };
  const CREATED_AT = Date.UTC(2026, 8, 29, 14);
  const EDITED_AT = CREATED_AT + 20 * 60_000;

  const AARON: ActorSource = {
    id: "actor-aaron",
    kind: "external",
    displayName: "Aaron Boodman",
    externalWorkspaceName: "Rocicorp",
    sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
  };
  const FABIA: ActorSource = {
    id: "actor-fabia",
    kind: "external",
    displayName: "Fabia Becaus",
    sourcePeer: { kind: "reintersect", displayName: "Sandbox", avatarUrl: null },
  };
  const GRACE: ActorSource = {
    id: "member-grace",
    kind: "member",
    member: {
      id: "member-grace",
      user: { name: "Grace Hopper", firstName: "Grace", lastName: "Hopper", image: null },
    },
  };
  const DEPLOY_BOT: ActorSource = {
    id: "app-deploys",
    kind: "app",
    displayName: "Deploy bot",
    appStream: { id: "stream-deploys", name: "Deploys", revokedAt: null },
  };
  const AGENT: ActorSource = { id: "reintersect", kind: "agent" };

  const REPLIES: readonly StoryReply[] = [
    {
      id: "slack",
      author: actorIdentity(AARON, OPTIONS),
      internal: false,
      unread: false,
      edited: false,
    },
    {
      id: "workspace",
      author: actorIdentity(FABIA, OPTIONS),
      internal: false,
      unread: true,
      edited: true,
    },
    {
      id: "internal",
      author: actorIdentity(GRACE, OPTIONS),
      internal: true,
      unread: true,
      edited: false,
    },
    {
      id: "app",
      author: actorIdentity(DEPLOY_BOT, OPTIONS),
      internal: false,
      unread: false,
      edited: false,
    },
    {
      id: "agent",
      author: actorIdentity(AGENT, OPTIONS),
      internal: false,
      unread: false,
      edited: false,
    },
  ];

  const POST_AUTHORS = [AARON, FABIA, DEPLOY_BOT];

  const storyPost = (author: ActorSource) =>
    ({ id: `post-${author.id}`, authorId: author.id, author }) as unknown as StoryPost;
</script>

<div
  class={cn(
    "flex flex-col gap-8 bg-background p-6 text-foreground",
    compact ? "w-[360px] px-2" : "max-w-2xl",
  )}
>
  <section class="flex flex-col gap-3">
    <h2 class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Post rows</h2>
    {#each POST_AUTHORS as author (author.id)}
      <Author post={storyPost(author)} teamSlug={TEAM_SLUG} class="px-4" />
    {/each}
  </section>

  <section class="flex flex-col gap-3">
    <h2 class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reply rows</h2>
    <div class="flex flex-col">
      {#each REPLIES as reply, index (reply.id)}
        <div
          class={cn(
            "flex flex-col border-x bg-muted/50",
            index === 0 && "rounded-t-3xl border-t",
            index === REPLIES.length - 1 && "rounded-b-3xl border-b",
          )}
        >
          {#if index > 0}
            <Separator />
          {/if}
          <div
            class={cn("flex items-center gap-2 px-4 py-4", reply.internal && INTERNAL_REPLY_SURFACE_CLASS)}
          >
            <ActorAvatar identity={reply.author} sizes="24px" class="size-6" />
            <ReplyMeta
              author={reply.author}
              createdAt={CREATED_AT}
              editedAt={reply.edited ? EDITED_AT : null}
              internal={reply.internal}
              unread={reply.unread}
              live={false}
            />
          </div>
        </div>
      {/each}
    </div>
  </section>
</div>
