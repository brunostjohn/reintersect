<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentExecutionPreviewStoryProvider from "./AgentExecutionPreviewStoryProvider.svelte";
  import AgentRunPreviewCard from "./AgentRunPreviewCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Agent run preview card",
    component: AgentRunPreviewCard,
    parameters: { layout: "centered" },
  });
</script>

{#snippet card(state: "loading" | "error" | "empty" | "populated" | "queued" | "failed")}
  <div class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-primary shadow-lg">
    <AgentExecutionPreviewStoryProvider {state} />
  </div>
{/snippet}

<Story name="Populated" asChild>{@render card("populated")}</Story>
<Story name="Starting" asChild>{@render card("queued")}</Story>
<Story name="Failed" asChild>{@render card("failed")}</Story>
<Story name="Narrow" asChild><div class="w-80">{@render card("failed")}</div></Story>
<Story name="Loading" asChild>{@render card("loading")}</Story>
<Story name="Error" asChild>{@render card("error")}</Story>
<Story name="Empty" asChild>{@render card("empty")}</Story>
