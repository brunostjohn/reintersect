<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import StepOutForm from "./StepOutForm.svelte";
  import StepOutPickerPlayground from "./StepOutPickerPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const onStepOut = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Step out picker",
    component: StepOutForm,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet form(initialText = "")}
  <CallStoryFrame class="flex items-start justify-center p-6">
    <div
      class="w-72 rounded-xl border border-card-foreground/15 bg-primary-foreground p-2 shadow-lg"
    >
      <StepOutForm {initialText} {onStepOut} />
    </div>
  </CallStoryFrame>
{/snippet}

<Story asChild name="Defaults">{@render form()}</Story>

<Story asChild name="Parsed time">{@render form("back in 15")}</Story>

<Story asChild name="Clock time">{@render form("3:30pm")}</Story>

<Story asChild name="Refused, too far">{@render form("in 300")}</Story>

<Story asChild name="Refused, passed">{@render form("in 0")}</Story>

<Story asChild name="Unreadable">{@render form("whenever")}</Story>

<Story asChild name="Popover from the leave menu"><StepOutPickerPlayground /></Story>

<Story asChild name="Phone" globals={PHONE}><StepOutPickerPlayground phone /></Story>
