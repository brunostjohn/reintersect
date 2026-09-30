<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RecapDeleteDialog from "./RecapDeleteDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap delete",
    component: RecapDeleteDialog,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };

  const onConfirm = () => undefined;
</script>

<Story name="Asking to confirm" args={{ open: true, pending: false, onConfirm }} />

<Story name="Deleting" args={{ open: true, pending: true, onConfirm }} />

<Story
  name="Asking to confirm, light mode"
  parameters={LIGHT}
  args={{ open: true, pending: false, onConfirm }}
/>

<Story
  name="Phone asking to confirm"
  globals={PHONE}
  args={{ open: true, pending: false, onConfirm }}
/>

<Story name="Phone deleting" globals={PHONE} args={{ open: true, pending: true, onConfirm }} />
