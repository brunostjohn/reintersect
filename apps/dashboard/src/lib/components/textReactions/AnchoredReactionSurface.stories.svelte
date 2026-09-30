<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AnchoredReactionSurfacePlayground from "./AnchoredReactionSurfacePlayground.svelte";
  import {
    ORPHANED_SURFACE_REACTIONS,
    SURFACE_REACTIONS,
  } from "./anchoredReactionSurfaceFixtures.ts";

  const { Story } = defineMeta({
    title: "Dashboard/Text reactions/Anchored reaction surface",
    component: AnchoredReactionSurfacePlayground,
    parameters: {
      layout: "centered",
      docs: {
        description: {
          component:
            "The source-agnostic surface fed by plain groups with no Zero and no signed-in member, as a guest recap renders it. Rows show a plain chip and names instead of member avatars.",
        },
      },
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
</script>

<Story name="Highlights at rest" args={{ reactions: SURFACE_REACTIONS }} />

<Story name="Open on a click" args={{ reactions: SURFACE_REACTIONS, open: true }} />

<Story name="Empty" args={{ reactions: [] }} />

<Story name="Orphaned anchor" args={{ reactions: ORPHANED_SURFACE_REACTIONS, open: true }} />

<Story
  name="Phone drawer"
  globals={{ viewport: { value: "phone390", isRotated: false } }}
  args={{ reactions: SURFACE_REACTIONS, open: true }}
/>

<Story
  name="Light mode"
  parameters={{ darkMode: { current: "light" } }}
  args={{ reactions: SURFACE_REACTIONS, open: true }}
/>
