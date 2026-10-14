<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MentionShell from "./MentionShell.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Mentions/Context menu",
    component: MentionShell,
    args: {
      id: "post-1",
      label: "Release plan",
      serializedType: "post",
      typeLabel: "Post",
      unavailableTitle: "This post isn't available",
      href: "/circles/engineering/conversation/release-plan#reply-1",
      onActivate: () => undefined,
    },
  });
</script>

{#snippet chip()}
  Release plan
{/snippet}

{#snippet details()}
  <div class="p-4">The release plan and its replies.</div>
{/snippet}

<Story name="Available" args={{ status: "available", chip, details }} />
<Story name="Loading" args={{ status: "loading", chip, details }} />
<Story name="Unavailable" args={{ status: "unavailable", chip, details }} />
<Story name="Error" args={{ status: "error", chip, details }} />
