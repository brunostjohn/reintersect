<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AuthCheckLoading from "./AuthCheckLoading.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Auth/Loading",
    component: AuthCheckLoading,
    args: { class: "min-h-screen" },
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Auth" />
<Story name="App startup" args={{ delay: 0 }} />
