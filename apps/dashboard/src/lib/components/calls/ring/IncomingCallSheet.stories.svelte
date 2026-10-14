<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import IncomingCallSheetPlayground from "./IncomingCallSheetPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const expectDeclineCloses = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /decline/i }));
    await expect(canvas.queryByRole("dialog")).toBeNull();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/DM incoming call",
    component: IncomingCallSheetPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Ringing" asChild>
  <AvatarDataStoryProvider><IncomingCallSheetPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Accepted" asChild>
  <AvatarDataStoryProvider><IncomingCallSheetPlayground phase="joining" /></AvatarDataStoryProvider>
</Story>

<Story name="Declined" asChild play={expectDeclineCloses}>
  <AvatarDataStoryProvider><IncomingCallSheetPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Missed" asChild>
  <AvatarDataStoryProvider><IncomingCallSheetPlayground phase="missed" /></AvatarDataStoryProvider>
</Story>

<Story name="Long name" asChild>
  <AvatarDataStoryProvider><IncomingCallSheetPlayground longName /></AvatarDataStoryProvider>
</Story>

<Story name="Phone" asChild globals={PHONE}>
  <AvatarDataStoryProvider><IncomingCallSheetPlayground layout="phone" /></AvatarDataStoryProvider>
</Story>

<Story name="Phone missed" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <IncomingCallSheetPlayground layout="phone" phase="missed" />
  </AvatarDataStoryProvider>
</Story>
