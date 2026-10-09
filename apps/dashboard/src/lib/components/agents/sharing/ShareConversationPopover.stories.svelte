<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import ShareConversationPopoverPlayground from "./ShareConversationPopoverPlayground.svelte";

  const openPopover = async () =>
    userEvent.click(
      await within(document.body).findByRole("button", {
        name: m.common_actions_share_conversation(),
      }),
    );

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
<Story name="Public link on" args={{ publicLink: "on" }} play={openPopover} />
<Story
  name="Public link on, not shared"
  args={{ publicLink: "on", shares: "none" }}
  play={openPopover}
/>
<Story
  name="Public link on, participant"
  args={{ publicLink: "on", viewer: "participant" }}
  play={openPopover}
/>
<Story name="Public link off" play={openPopover} />
<Story
  name="Public links off for the workspace"
  args={{ publicLink: "workspaceOff" }}
  play={openPopover}
/>
