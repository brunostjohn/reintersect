<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamDialogsPlayground from "./AppStreamDialogsPlayground.svelte";
  import RegenerateAppStreamUrlDialog from "./RegenerateAppStreamUrlDialog.svelte";
  import RevokeAppStreamDialog from "./RevokeAppStreamDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle apps/URL dialogs",
    parameters: { layout: "fullscreen" },
  });

  const STREAM = { id: "stream-github", name: "GitHub" };
</script>

<Story name="Regenerate">
  <AppStreamDialogsPlayground>
    <RegenerateAppStreamUrlDialog open slug="engineering" stream={STREAM} onOpenChange={() => {}} />
  </AppStreamDialogsPlayground>
</Story>

<Story name="Revoke">
  <AppStreamDialogsPlayground>
    <RevokeAppStreamDialog open stream={STREAM} onOpenChange={() => {}} />
  </AppStreamDialogsPlayground>
</Story>
