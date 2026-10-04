<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FileNodeChooserStoryHarness from "./FileNodeChooserStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/File Node",
    component: FileNodeChooserStoryHarness,
  });
</script>

<Story name="Pdf Static" args={{ mode: "static", fixture: "pdf" }} />
<Story name="Pdf Interactive" args={{ mode: "interactive", fixture: "pdf" }} />
<Story name="Pdf Editable" args={{ mode: "editable", fixture: "pdf" }} />
<Story name="Text Static" args={{ mode: "static", fixture: "ts" }} />
<Story name="Text Interactive" args={{ mode: "interactive", fixture: "ts" }} />
<Story name="Text Editable" args={{ mode: "editable", fixture: "ts" }} />
<Story name="Text Preview Static" args={{ mode: "static", fixture: "ts", withPreview: true }} />
<Story
  name="Text Preview Interactive"
  args={{ mode: "interactive", fixture: "ts", withPreview: true }}
/>
<Story name="Other Static" args={{ mode: "static", fixture: "bin" }} />
<Story name="Other Interactive" args={{ mode: "interactive", fixture: "bin" }} />
<Story name="Other Editable" args={{ mode: "editable", fixture: "bin" }} />
<Story
  name="Uploaded Pdf Interactive"
  args={{ mode: "interactive", fixture: "pdf", uploaded: true }}
/>
<Story name="Uploaded Text Static" args={{ mode: "static", fixture: "ts", uploaded: true }} />
<Story
  name="Uploaded Pdf Read-only Without Downloads"
  args={{ mode: "interactive", fixture: "pdf", uploaded: true, downloads: false }}
/>
