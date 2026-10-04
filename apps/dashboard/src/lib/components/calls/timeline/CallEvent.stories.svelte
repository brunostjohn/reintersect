<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import CallEventPlayground from "./CallEventPlayground.svelte";

  const LONG_FIRST_NAME = "Anne-Marguerite";
  const LONG_LAST_NAME = "Delacroix-Okafor";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Timeline event",
    component: CallEventPlayground,
  });
</script>

<Story name="Call started" asChild>
  <AvatarDataStoryProvider><CallEventPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Call ended with recap" asChild>
  <AvatarDataStoryProvider><CallEventPlayground kind="callEnded" /></AvatarDataStoryProvider>
</Story>

<Story name="Call ended, still transcribing" asChild>
  <AvatarDataStoryProvider>
    <CallEventPlayground kind="callEnded" processingStatus="transcribing" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Call moved" asChild>
  <AvatarDataStoryProvider><CallEventPlayground kind="callMoved" /></AvatarDataStoryProvider>
</Story>

<Story name="Call moved, narrow width" asChild>
  <AvatarDataStoryProvider>
    <CallEventPlayground
      kind="callMoved"
      firstName={LONG_FIRST_NAME}
      lastName={LONG_LAST_NAME}
      width={240}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Call started, long name" asChild>
  <AvatarDataStoryProvider>
    <CallEventPlayground firstName={LONG_FIRST_NAME} lastName={LONG_LAST_NAME} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Call started, narrow width" asChild>
  <AvatarDataStoryProvider>
    <CallEventPlayground firstName={LONG_FIRST_NAME} lastName={LONG_LAST_NAME} width={240} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Call ended, narrow width" asChild>
  <AvatarDataStoryProvider>
    <CallEventPlayground kind="callEnded" width={200} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Started by someone from a connected workspace" asChild>
  <CallEventPlayground by="external" firstName="Dana" lastName="Okafor" />
</Story>

<Story name="Mirrored call started in the other workspace" asChild>
  <CallEventPlayground host="connected" by="external" firstName="Dana" lastName="Okafor" />
</Story>

<Story name="Mirrored call ended with recap" asChild>
  <CallEventPlayground host="connected" kind="callEnded" />
</Story>

<Story name="Mirrored call ended, still transcribing" asChild>
  <CallEventPlayground host="connected" kind="callEnded" processingStatus="transcribing" />
</Story>

<Story name="Mirrored call moved, narrow width" asChild>
  <CallEventPlayground
    host="connected"
    by="external"
    kind="callMoved"
    firstName="Dana"
    lastName="Okafor-Whitfield"
    width={280}
  />
</Story>
