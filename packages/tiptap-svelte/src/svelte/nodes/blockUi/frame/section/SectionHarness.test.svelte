<script lang="ts">
  import { untrack } from "svelte";
  import {
    type BlockUiSections,
    provideBlockUiSections,
  } from "#svelte/nodes/blockUi/frame/sections.svelte.ts";
  import { createHtmlComponent } from "#svelte/staticRenderer/renderSegments.ts";
  import Section from "./Section.svelte";

  interface Props {
    sections: BlockUiSections;
    handle?: string;
    title?: string;
    collapsed?: boolean;
  }

  const { sections, handle, title, collapsed }: Props = $props();

  const nodes = [{ type: "uiText" }];
  const configs = [createHtmlComponent("<p>Section body</p>")];

  provideBlockUiSections(untrack(() => sections));
</script>

<Section {handle} {title} {collapsed} {nodes} {configs} />
