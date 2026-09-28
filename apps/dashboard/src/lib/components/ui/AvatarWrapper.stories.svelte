<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import AvatarWrapper from "./AvatarWrapper.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/UI/Avatar wrapper",
    component: AvatarWrapper,
  });

  const STAMP = 1_756_000_000_000;

  const ada = { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" };
</script>

<Story name="Loading" asChild>
  <AvatarDataStoryProvider>
    <AvatarWrapper sizes="64px" memberId="member-ada" class="size-16" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Missing profile" asChild>
  <AvatarDataStoryProvider>
    <AvatarWrapper sizes="64px" memberId="member-ada" user={null} class="size-16" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Empty" asChild>
  <AvatarDataStoryProvider>
    <AvatarWrapper
      sizes="64px"
      memberId="member-ada"
      user={{ ...ada, image: null }}
      class="size-16"
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Pending transform" asChild>
  <AvatarDataStoryProvider>
    <AvatarWrapper
      sizes="64px"
      memberId="member-ada"
      user={{ ...ada, image: "storybook/avatars/ada.png", imageTransformedAt: null }}
      class="size-16"
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Populated" asChild>
  <AvatarDataStoryProvider>
    <AvatarWrapper
      sizes="64px"
      memberId="member-ada"
      user={{ ...ada, image: "storybook/avatars/ada.png", imageTransformedAt: STAMP }}
      class="size-16"
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Error" asChild>
  <AvatarDataStoryProvider>
    <AvatarWrapper
      sizes="64px"
      memberId="member-grace"
      user={{
      firstName: "Grace",
      lastName: "Hopper",
      name: "Grace Hopper",
      image: "storybook/avatars/missing.png",
      imageTransformedAt: STAMP,
    }}
      class="size-16"
    />
  </AvatarDataStoryProvider>
</Story>
