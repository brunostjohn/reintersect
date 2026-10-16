<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, person, text, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Person",
    component: BlockUiStoryHarness,
  });

  const PEOPLE = block(
    "People in running text",
    uiText(
      undefined,
      text("Assigned to "),
      person("Ada Lovelace", { avatarAssetId: "avatar_ada" }),
    ),
    uiText(
      undefined,
      text("Opened by "),
      person("Grace Hopper", { href: "https://github.com/grace" }),
      text(" and reviewed by "),
      person("Katherine Johnson", { memberId: "member_katherine" }),
    ),
  );

  const LONG = block(
    "A long name wraps as one chip and clamps at two lines",
    uiText(
      undefined,
      person("Maria Gaetana Agnesi de la Cruz-Hernández Montgomery", {
        href: "https://example.com/people/maria",
      }),
    ),
  );
</script>

<Story name="Inline" args={{ tree: PEOPLE }} />
<Story name="Inline, dark" args={{ tree: PEOPLE, theme: "dark" }} />
<Story name="Long name, narrow" args={{ tree: LONG, width: "narrow" }} />
