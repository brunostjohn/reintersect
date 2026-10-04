<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportsPanel from "./ImportsPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings panel",
    component: ImportsPanel,
  });
</script>

<Story asChild name="With a description">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <ImportsPanel
      id="story-panel"
      title={m.settings_imports_export_heading()}
      description={m.settings_imports_export_description({ provider: "slack" })}
    >
      <p class="px-4 py-3.5 text-[13px] sm:px-5">{m.settings_imports_export_gone()}</p>
    </ImportsPanel>
  </div>
</Story>

<Story asChild name="Title only">
  <div class="w-full max-w-[704px] bg-background p-4 text-foreground">
    <ImportsPanel id="story-panel-plain" title={m.settings_imports_past_heading()}>
      <p class="px-4 py-3.5 text-[13px] sm:px-5">{m.settings_imports_status_completed()}</p>
    </ImportsPanel>
  </div>
</Story>
