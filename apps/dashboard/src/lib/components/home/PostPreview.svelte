<script lang="ts">
  import { cn } from "@reintersect/ui";
  import type { Component } from "svelte";
  import PostPreviewTag from "./PostPreviewTag.svelte";

  interface Props {
    author: {
      firstName: string;
      image?: string;
    };
    title: string;
    content: string;
    tags: { name: string; colors: [`text-${string}-50`, `bg-${string}-900`, `bg-${string}-500`] }[];
    comments?: number;
    circle: {
      name: string;
      emoji: string;
    };
    seen?: boolean;
  }

  const { author, title, content, tags, comments, circle, seen }: Props = $props();
</script>

<div class={cn("flex items-center gap-3 align-middle", { "opacity-50": seen })}>
  <img src={author.image} alt={author.firstName} class="size-12 rounded-full" />
  <div>
    <div class="flex items-center gap-1 align-middle">
      {#each tags as tag}
        <PostPreviewTag name={tag.name} colors={tag.colors} />
      {/each}
      <p class="text-lg font-semibold">{title}</p>
    </div>
    <div class="flex items-center gap-2 align-middle">
      {#if comments}
        <div
          class="flex aspect-square size-5 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <p class="text-xs">{comments}</p>
        </div>
      {/if}
      <p class="text-sm text-muted-foreground">
        {author.firstName}: {content}
      </p>
    </div>
  </div>
  <div class="ml-auto flex items-center gap-2 rounded-full border px-2 py-2 align-middle">
    <span class="leading-none">{circle.emoji}</span>
    <p class="text-xs font-medium">{circle.name}</p>
  </div>
</div>
