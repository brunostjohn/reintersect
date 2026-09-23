<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationPanelDrawerPlayground from "./ConversationPanelDrawerPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Conversation panel drawer",
    component: ConversationPanelDrawerPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
    globals: { viewport: { value: "phone390", isRotated: false } },
  });
</script>

<Story name="Populated" />
<Story name="Closed" args={{ open: false }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Empty read-only" args={{ state: "empty", canWrite: false }} />
