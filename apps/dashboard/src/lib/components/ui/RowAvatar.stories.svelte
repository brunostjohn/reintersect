<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RowAvatar from "./RowAvatar.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/UI/Row avatar",
    component: RowAvatar,
  });

  const STAMP = 1_756_000_000_000;

  const ada = { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" };
</script>

<Story name="Empty" asChild>
  <RowAvatar sizes="32px" memberId="member-ada" user={{ ...ada, image: null }} class="size-8" />
</Story>

<Story name="Missing user" asChild>
  <RowAvatar sizes="32px" memberId="member-ada" user={null} class="size-8" />
</Story>

<Story name="Pending transform" asChild>
  <RowAvatar
    sizes="32px"
    memberId="member-ada"
    user={{ ...ada, image: "storybook/avatars/ada.png", imageTransformedAt: null }}
    class="size-8"
  />
</Story>

<Story name="Populated" asChild>
  <RowAvatar
    sizes="32px"
    memberId="member-ada"
    user={{ ...ada, image: "storybook/avatars/ada.png", imageTransformedAt: STAMP }}
    class="size-8"
  />
</Story>

<Story name="Error" asChild>
  <RowAvatar
    sizes="32px"
    memberId="member-grace"
    user={{
      firstName: "Grace",
      lastName: "Hopper",
      name: "Grace Hopper",
      image: "storybook/avatars/missing.png",
      imageTransformedAt: STAMP,
    }}
    class="size-8"
  />
</Story>
