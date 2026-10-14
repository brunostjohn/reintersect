<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import DmCallButtonPlayground from "./DmCallButtonPlayground.svelte";
  import DmCallNoAnswer from "./DmCallNoAnswer.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const PARTNER = {
    memberId: "member-grace",
    name: "Grace Hopper",
    user: {
      firstName: "Grace",
      lastName: "Hopper",
      image: null,
      imageTransformedAt: null,
    },
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/DM call",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Call button" asChild>
  <AvatarDataStoryProvider><DmCallButtonPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Join an open call" asChild>
  <AvatarDataStoryProvider><DmCallButtonPlayground open /></AvatarDataStoryProvider>
</Story>

<Story name="No answer" asChild>
  <AvatarDataStoryProvider>
    <div class="h-[560px]">
      <DmCallNoAnswer partner={PARTNER} chatHref="#" onCallAgain={() => undefined} />
    </div>
  </AvatarDataStoryProvider>
</Story>

<Story name="No answer, calling again" asChild>
  <AvatarDataStoryProvider>
    <div class="h-[560px]">
      <DmCallNoAnswer partner={PARTNER} chatHref="#" calling onCallAgain={() => undefined} />
    </div>
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone no answer" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <div class="h-[100dvh]">
      <DmCallNoAnswer partner={PARTNER} chatHref="#" onCallAgain={() => undefined} />
    </div>
  </AvatarDataStoryProvider>
</Story>
