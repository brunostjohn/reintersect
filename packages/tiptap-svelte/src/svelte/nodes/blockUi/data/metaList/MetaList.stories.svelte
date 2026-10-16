<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { badge, node, person, status, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Meta List",
    component: BlockUiDataStoryHarness,
  });

  const item = (icon: string | undefined, ...content: ReturnType<typeof text>[]) =>
    node("uiMetaItem", icon === undefined ? {} : { icon }, content);

  const POPULATED = [
    node("uiMetaList", {}, [
      item("git-branch", text("main")),
      item("clock", text("Updated 4 min ago")),
      item(undefined, status("success", "Checks passed")),
      item("user", person({ name: "Ada Lovelace", avatarAssetId: "avatar_ada" })),
      item("tag", badge({ label: "v2.4.0", tone: "info" })),
    ]),
  ];

  const LONG = [
    node("uiMetaList", {}, [
      item("folder", text("apps/dashboard/src/lib/components/editor/adapters")),
      item("hash", text("9f1c2e7b4a6d8e0f2b3c4d5e6f708192a3b4c5d6")),
      item("map-pin", text("Dublin, Ireland")),
    ]),
  ];
</script>

<Story name="Populated" args={{ content: POPULATED }} />
<Story name="Long values" args={{ content: LONG, width: "narrow" }} />
<Story name="Wrapping at 320" args={{ content: [...POPULATED, ...LONG], width: "narrow" }} />
<Story name="Dark" args={{ content: POPULATED, theme: "dark" }} />
