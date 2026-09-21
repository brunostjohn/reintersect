<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import InviteControlsPlayground from "./InviteControlsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Invite trigger",
    component: InviteControlsPlayground,
  });
</script>

<Story name="Populated" />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
