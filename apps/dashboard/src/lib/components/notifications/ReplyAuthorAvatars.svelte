<script lang="ts">
  import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { cn, FacehashAvatar, ReintersectMarkAvatar } from "@reintersect/ui";
  import { AppStreamAvatar } from "$lib/components/identity";

  interface ReplyAuthor {
    avatar?: string;
    id: string;
    kind: "member" | "app" | "imported" | "agent" | "external";
    name: string;
  }

  interface Props {
    authors: readonly ReplyAuthor[];
    class?: string;
  }

  const { authors, class: className }: Props = $props();
</script>

<div
  class={cn("relative grid aspect-square grid-cols-2 grid-rows-2", className)}
  role="img"
  aria-label={m.notifications_reply_authors_label({ count: authors.length })}
>
  {#each authors.slice(0, 3) as author, index (author.id)}
    {@const cornerClass = cn("col-span-1 row-span-1 size-full rounded-none", {
      "rounded-tl-md": index === 0,
      "rounded-bl-md": index === 2,
      "rounded-tr-md": index === 1,
    })}
    {#if author.kind === "agent"}
      <ReintersectMarkAvatar class={cn(cornerClass, "ring-1 ring-black/10 dark:ring-white/15")} />
    {:else if author.kind === "app" && author.avatar === undefined}
      <AppStreamAvatar avatar={{ kind: "glyph" }} class={cn(cornerClass, "ring-0 dark:ring-0")} />
    {:else if author.kind === "external"}
      <ExternalPersonAvatar
        id={author.id}
        name={author.name}
        imageUrl={author.avatar}
        class={cornerClass}
      />
    {:else}
      <FacehashAvatar
        id={author.id}
        name={author.name}
        imageUrl={author.avatar}
        class={cornerClass}
      />
    {/if}
  {/each}
  {#if authors.length === 3 || authors.length === 2}
    <div
      class="row-span-1 flex items-center justify-center bg-muted text-center"
      class:col-span-2={authors.length === 2}
      class:col-span-1={authors.length === 3}
      class:aspect-square={authors.length === 3}
      class:rounded-br-md={authors.length === 3}
      class:rounded-b-md={authors.length === 2}
    >
      <MessageCircleReply class="size-3" />
    </div>
  {/if}
  {#if authors.length > 3}
    <div
      class="col-span-1 row-span-1 flex aspect-square items-center justify-center rounded-br-md bg-muted text-center"
    >
      <p class="mt-px text-[0.5rem]">+{authors.length - 3}</p>
    </div>
  {/if}
</div>
