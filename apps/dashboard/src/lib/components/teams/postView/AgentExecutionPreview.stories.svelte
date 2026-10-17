<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentExecutionPreview from "./AgentExecutionPreview.svelte";
  import AgentExecutionPreviewStoryProvider from "./AgentExecutionPreviewStoryProvider.svelte";

  type PreviewStoryState = NonNullable<
    ComponentProps<typeof AgentExecutionPreviewStoryProvider>["state"]
  >;

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Agent execution preview",
    component: AgentExecutionPreview,
    parameters: { layout: "centered" },
  });
</script>

{#snippet preview(state: PreviewStoryState)}
  <div class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-primary shadow-lg">
    <AgentExecutionPreviewStoryProvider {state} />
  </div>
{/snippet}

<Story name="Populated" asChild>{@render preview("populated")}</Story>
<Story name="Starting" asChild>{@render preview("queued")}</Story>
<Story name="Failed" asChild>{@render preview("failed")}</Story>
<Story name="Waiting for approval" asChild>{@render preview("waitingApproval")}</Story>
<Story name="Waiting for input" asChild>{@render preview("waitingInput")}</Story>
<Story name="Waiting for a connection" asChild>{@render preview("waitingConnection")}</Story>
<Story name="Not waiting" asChild>{@render preview("notWaiting")}</Story>
<Story name="Loading" asChild>{@render preview("loading")}</Story>
<Story name="Error" asChild>{@render preview("error")}</Story>
<Story name="Empty" asChild>{@render preview("empty")}</Story>
