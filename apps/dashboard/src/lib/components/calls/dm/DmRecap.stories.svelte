<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import DmRecapPlayground from "./DmRecapPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/DM recap",
    component: DmRecapPlayground,
    parameters: { layout: "fullscreen" },
  });

  const marksTheGuessedOwner = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(
      () =>
        expect(canvasElement.textContent).toContain(m.calls_recap_voice_probably({ name: "Noor" })),
      { timeout: 10_000 },
    );
  };
</script>

<Story name="Ready" asChild>
  <AvatarDataStoryProvider><DmRecapPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Loading" asChild>
  <AvatarDataStoryProvider><DmRecapPlayground phase="loading" /></AvatarDataStoryProvider>
</Story>

<Story name="Writing the recap" asChild>
  <AvatarDataStoryProvider><DmRecapPlayground phase="summarizing" /></AvatarDataStoryProvider>
</Story>

<Story name="Transcript failed to load" asChild>
  <AvatarDataStoryProvider><DmRecapPlayground transcriptState="error" /></AvatarDataStoryProvider>
</Story>

<Story name="Deleted" asChild>
  <AvatarDataStoryProvider><DmRecapPlayground phase="deleted" /></AvatarDataStoryProvider>
</Story>

<Story name="Missing" asChild>
  <AvatarDataStoryProvider><DmRecapPlayground phase="missing" /></AvatarDataStoryProvider>
</Story>

<Story name="Next step from a guessed voice" asChild play={marksTheGuessedOwner}>
  <AvatarDataStoryProvider><DmRecapPlayground probable /></AvatarDataStoryProvider>
</Story>

<Story name="Phone, next step from a guessed voice" asChild globals={PHONE}>
  <AvatarDataStoryProvider><DmRecapPlayground probable /></AvatarDataStoryProvider>
</Story>

<Story name="Phone" asChild globals={PHONE}>
  <AvatarDataStoryProvider><DmRecapPlayground /></AvatarDataStoryProvider>
</Story>
