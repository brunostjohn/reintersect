<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StartedFromDirectMessageChipPlayground from "./StartedFromDirectMessageChipPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Started From Direct Message Chip",
    component: StartedFromDirectMessageChipPlayground,
  });
</script>

<Story name="You asked" />
<Story name="The other person asked" args={{ asker: "partner" }} />
<Story name="Long name" args={{ partnerName: "Maximiliana-Josephine" }} />
<Story name="Note to self" args={{ noteToSelf: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Message gone or not yours" args={{ state: "empty" }} />
