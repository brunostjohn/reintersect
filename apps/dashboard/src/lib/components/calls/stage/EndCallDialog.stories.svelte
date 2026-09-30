<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import EndCallDialog from "./EndCallDialog.svelte";
  import LeaveCallDialog from "./LeaveCallDialog.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const noop = () => undefined;

  const { Story } = defineMeta({
    title: "Dashboard/Calls/End and leave dialogs",
    component: EndCallDialog,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="End for everyone">
  <CallStoryFrame class="h-dvh"><EndCallDialog open onConfirm={noop} /></CallStoryFrame>
</Story>

<Story asChild name="Ending">
  <CallStoryFrame class="h-dvh"><EndCallDialog open pending onConfirm={noop} /></CallStoryFrame>
</Story>

<Story asChild name="End for everyone on a phone" globals={PHONE}>
  <CallStoryFrame class="h-dvh"><EndCallDialog open onConfirm={noop} /></CallStoryFrame>
</Story>

<Story asChild name="Leave this page">
  <CallStoryFrame class="h-dvh"><LeaveCallDialog open onLeave={noop} /></CallStoryFrame>
</Story>

<Story asChild name="Leave this page on a phone" globals={PHONE}>
  <CallStoryFrame class="h-dvh"><LeaveCallDialog open onLeave={noop} /></CallStoryFrame>
</Story>
