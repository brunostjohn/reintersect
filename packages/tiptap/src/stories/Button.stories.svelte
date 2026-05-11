<script module lang="ts">
  import type { Snippet } from "svelte";
  import { Button } from "@reintersect/ui";
  import { Args, defineMeta } from "@storybook/addon-svelte-csf";

  const { Story } = defineMeta<Snippet<[{ text: string }]> & { text: string }, typeof Button>({
    component: Button,
    args: {
      text: "Button",
    },
  });
</script>

<Story name="Default" args={{ text: "abcd" }}>
  {#snippet template({text})}
    <Button>{text}</Button>
  {/snippet}
</Story>
