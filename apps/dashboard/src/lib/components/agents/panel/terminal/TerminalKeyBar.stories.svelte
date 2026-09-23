<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TerminalKeyBarPlayground from "./TerminalKeyBarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Terminal Key Bar",
    component: TerminalKeyBarPlayground,
  });
</script>

<Story name="Idle" />
<Story name="Sticky Ctrl" args={{ stickyCtrl: true }} />
<Story name="Disabled" args={{ disabled: true }} />
<Story name="Phone width" args={{ phone: true }} />
