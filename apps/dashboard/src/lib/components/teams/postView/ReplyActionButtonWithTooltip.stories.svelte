<script module lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReplyActionButtonWithTooltip from "./ReplyActionButtonWithTooltip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply action button",
    component: ReplyActionButtonWithTooltip,
    parameters: { layout: "centered" },
  });
</script>

{#snippet action(mobile = false, live = true, disabled = false)}
  <Tooltip.Provider>
    <ReplyActionButtonWithTooltip
      icon={Ellipsis}
      tooltip={m.common_a11y_more_options()}
      {mobile}
      {live}
      buttonProps={{ disabled }}
    />
  </Tooltip.Provider>
{/snippet}

<Story name="Populated" asChild>{@render action()}</Story>
<Story name="Touch target" asChild>{@render action(true)}</Story>
<Story name="Disabled" asChild>{@render action(false, true, true)}</Story>
<Story name="Noninteractive" asChild>{@render action(false, false)}</Story>
<Story name="Narrow reply" asChild>
  <div class="@container/reply w-80">{@render action(true)}</div>
</Story>
