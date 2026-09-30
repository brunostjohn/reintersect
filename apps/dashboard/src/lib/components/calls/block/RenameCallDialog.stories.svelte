<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RenameCallDialog from "./RenameCallDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Rename call dialog",
    component: RenameCallDialog,
    args: {
      open: true,
      conversationTitle: "Pricing page before the beta opens",
      onSave: () => undefined,
    },
  });
</script>

<Story name="Unnamed" args={{ currentTitle: null }} />

<Story name="Named" args={{ currentTitle: "Rollout go/no-go" }} />

<Story
  name="Phone"
  args={{ currentTitle: null }}
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>
