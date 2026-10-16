<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Reference",
    component: BlockUiDataStoryHarness,
  });

  const reference = (url: string, display: string) => node("uiReference", { url, display });

  const CHIPS = [
    reference("https://linear.app/acme/issue/ENG-1", "chip"),
    reference("https://github.com/reintersect/reintersect/pull/1944", "chip"),
    reference("https://docs.example.com/guides/deploying-safely", "chip"),
  ];

  const BLOCKS = [
    reference("https://github.com/reintersect/reintersect/pull/1944", "block"),
    reference("https://docs.example.com/guides/deploying-safely", "block"),
  ];

  const LINKS = [
    reference("https://linear.app/acme/issue/ENG-1", "link"),
    reference(
      "https://docs.example.com/guides/a/really/deeply/nested/path/that/keeps/going/until/it/wraps",
      "link",
    ),
  ];
</script>

<Story name="Chip" args={{ content: CHIPS }} />
<Story name="Block requested, no preview yet" args={{ content: BLOCKS }} />
<Story name="Link" args={{ content: LINKS, width: "narrow" }} />
<Story name="Dark" args={{ content: [...CHIPS, ...LINKS], theme: "dark" }} />
