<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import InviteControlsPlayground from "./InviteControlsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Actions",
    component: InviteControlsPlayground,
    args: { menu: true },
  });
</script>

<Story name="Populated" />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />

<Story name="Member hides app creation" args={{ role: "member" }} />
