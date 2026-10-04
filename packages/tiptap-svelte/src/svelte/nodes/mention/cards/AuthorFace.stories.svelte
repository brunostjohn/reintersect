<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AuthorFace from "./AuthorFace.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Author Face",
    parameters: { layout: "fullscreen" },
  });

  const SIZES = ["size-4", "size-5", "size-9"] as const;
</script>

{#snippet faces()}
  <div class="flex flex-col gap-4">
    {#each SIZES as size (size)}
      <div class="flex items-center gap-3">
        <AuthorFace id="member-ada" name="Ada Lovelace" class={size} />
        <AuthorFace id="app-linear" name="Linear sync" kind="app" class={size} />
        <AuthorFace
          id="reintersect"
          name={m.common_labels_reintersect()}
          kind="agent"
          class={size}
        />
      </div>
    {/each}
  </div>
{/snippet}

<Story name="Member, app and agent">
  <div class="grid grid-cols-1 sm:grid-cols-2">
    <div class="bg-background p-8 text-foreground">{@render faces()}</div>
    <div class="dark bg-background p-8 text-foreground">{@render faces()}</div>
  </div>
</Story>
