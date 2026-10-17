<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationStatusIcon from "./ConversationStatusIcon.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation status icon",
    component: ConversationStatusIcon,
    render: template,
    parameters: { layout: "centered" },
    args: { isWaiting: false, isGenerating: false, hasError: false, class: "size-3.5" },
  });
</script>

{#snippet template(args: ComponentProps<typeof ConversationStatusIcon>)}
  <span class="grid size-4 place-items-center text-muted-foreground">
    <ConversationStatusIcon {...args} />
  </span>
{/snippet}

<Story name="Waiting for approval" args={{ isWaiting: true, isGenerating: true }} />

<Story name="Not waiting, generating" args={{ isGenerating: true }} />

<Story name="Failed" args={{ hasError: true }} />

<Story name="Idle renders nothing" />
