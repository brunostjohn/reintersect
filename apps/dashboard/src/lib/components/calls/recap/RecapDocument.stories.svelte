<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import RecapDocumentPlayground from "./RecapDocumentPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap",
    component: RecapDocumentPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const TABLET = { viewport: { value: "tablet", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };

  const openFromTimestamp = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const [chip] = await within(canvasElement).findAllByRole("button", {
      name: /^Jump to .+ in the transcript$/u,
    });

    if (chip) await userEvent.click(chip);
  };

  const openMenu = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: "Recap actions" }),
    );
  };
</script>

<Story name="Ready" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Light mode" asChild parameters={LIGHT}>
  <AvatarDataStoryProvider><RecapDocumentPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Menu open" asChild play={openMenu}>
  <AvatarDataStoryProvider><RecapDocumentPlayground followUp /></AvatarDataStoryProvider>
</Story>

<Story name="Menu open, phone" asChild globals={PHONE} play={openMenu}>
  <AvatarDataStoryProvider><RecapDocumentPlayground followUp /></AvatarDataStoryProvider>
</Story>

<Story name="Transcript panel" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Transcript panel, light mode" asChild parameters={LIGHT}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Opened from a timestamp" asChild play={openFromTimestamp}>
  <AvatarDataStoryProvider><RecapDocumentPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Filtered to next steps" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground view="next-steps" />
  </AvatarDataStoryProvider>
</Story>

<Story name="External call" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground fixture="pitched" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Assessing a vendor" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground fixture="assess" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Notes only" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground fixture="notesOnly" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Mixed purposes" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground fixture="mixed" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Jumped to a citation" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground focusSeq={6} /></AvatarDataStoryProvider>
</Story>

<Story name="Degraded" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="degraded" /></AvatarDataStoryProvider>
</Story>

<Story name="Transcribing" asChild>
  <AvatarDataStoryProvider
    ><RecapDocumentPlayground phase="transcribing" /></AvatarDataStoryProvider
  >
</Story>

<Story name="Writing the summary" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="summarizing" /></AvatarDataStoryProvider>
</Story>

<Story name="Failed" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="failed" /></AvatarDataStoryProvider>
</Story>

<Story name="No audio" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="skipped" /></AvatarDataStoryProvider>
</Story>

<Story name="Transcript loading" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground transcriptState="loading" initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Transcript didn't load" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground transcriptState="error" initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Chat" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground initialPane="chat" /></AvatarDataStoryProvider>
</Story>

<Story name="Long call" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground long /></AvatarDataStoryProvider>
</Story>

<Story name="Long call, jumped to the end" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long focusSeq={1999} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Long call, chat" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long initialPane="chat" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Long call, jumped to a chat message" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long initialPane="chat" focusMessageId="long-chat-250" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Tablet, transcript sheet" asChild globals={TABLET}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Tablet, opened from a timestamp" asChild globals={TABLET} play={openFromTimestamp}>
  <AvatarDataStoryProvider><RecapDocumentPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Phone 390" asChild globals={PHONE_390}>
  <AvatarDataStoryProvider><RecapDocumentPlayground followUp /></AvatarDataStoryProvider>
</Story>

<Story name="Phone 390, transcript sheet" asChild globals={PHONE_390}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone" asChild globals={PHONE}>
  <AvatarDataStoryProvider><RecapDocumentPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Phone, external call" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground fixture="pitched" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone transcript" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone chat" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long initialPane="chat" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone, jumped to the end" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground long focusSeq={1999} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone degraded" asChild globals={PHONE}>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="degraded" /></AvatarDataStoryProvider>
</Story>

<Story name="Phone transcribing" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground phase="transcribing" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Deleted" asChild>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="deleted" /></AvatarDataStoryProvider>
</Story>

<Story name="Deleted, light mode" asChild parameters={LIGHT}>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="deleted" /></AvatarDataStoryProvider>
</Story>

<Story name="Phone deleted" asChild globals={PHONE}>
  <AvatarDataStoryProvider><RecapDocumentPlayground phase="deleted" /></AvatarDataStoryProvider>
</Story>

<Story name="Menu open, organiser can delete" asChild play={openMenu}>
  <AvatarDataStoryProvider><RecapDocumentPlayground deletable /></AvatarDataStoryProvider>
</Story>

<Story name="Transcript with off-the-record gaps" asChild>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground phase="offRecord" initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone transcript with off-the-record gaps" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <RecapDocumentPlayground phase="offRecord" initialPane="transcript" />
  </AvatarDataStoryProvider>
</Story>
