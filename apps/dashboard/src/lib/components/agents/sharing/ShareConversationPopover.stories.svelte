<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ShareConversationPopoverPlayground from "./ShareConversationPopoverPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Share conversation pill",
    component: ShareConversationPopoverPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Circle"
  parameters={{
    docs: {
      description: {
        story:
          "Shared with one circle. The circle emoji sits straight on the pill at the size a member avatar takes, with no disc and no ring, the way circles read in the sidebar.",
      },
    },
  }}
/>
<Story name="Circle and member" args={{ shares: "circleAndMember" }} />
<Story name="Member" args={{ shares: "member" }} />
<Story name="Not shared" args={{ shares: "none" }} />
