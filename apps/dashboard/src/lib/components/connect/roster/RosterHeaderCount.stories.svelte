<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import RosterHeaderCountPlayground from "./RosterHeaderCountPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Roster count in the header card",
    component: RosterHeaderCountPlayground,
    parameters: {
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
  });

  const phoneViewport = { viewport: { value: "phone390", isRotated: false } };

  const chipNamed = (name: string) => within(document.body).findByRole("button", { name });

  const hoverChip = async () => {
    await userEvent.hover(await chipNamed(m.connect_sidebar_header_connected()));
  };

  const hoverPausedChip = async () => {
    await userEvent.hover(await chipNamed(m.connect_sidebar_paused()));
  };

  const tapChip = async () => {
    await userEvent.click(await chipNamed(m.connect_sidebar_header_connected()));
  };
</script>

<Story name="Discord count" args={{ provider: "discord", rosterCount: 142 }} play={hoverChip} />
<Story name="Slack count" args={{ provider: "slack", rosterCount: 38 }} play={hoverChip} />
<Story name="One person" args={{ provider: "discord", rosterCount: 1 }} play={hoverChip} />
<Story name="Large server" args={{ provider: "discord", rosterCount: 48_210 }} play={hoverChip} />
<Story
  name="Empty roster hides the line"
  args={{ provider: "discord", rosterCount: 0 }}
  play={hoverChip}
/>
<Story
  name="Paused Discord peer"
  args={{ provider: "discord", rosterCount: 142, paused: true }}
  play={hoverPausedChip}
/>
<Story
  name="Long server name"
  args={{
    provider: "discord",
    rosterCount: 1204,
    serverName: "Acme Robotics Worldwide Partner Community Server",
  }}
  play={hoverChip}
/>
<Story
  name="Phone, Discord count"
  args={{ provider: "discord", rosterCount: 142 }}
  globals={phoneViewport}
  play={tapChip}
/>
