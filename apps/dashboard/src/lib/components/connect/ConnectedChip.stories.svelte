<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import ConnectedCirclePlayground from "./ConnectedCirclePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Connected chip",
    component: ConnectedCirclePlayground,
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

  const hoverChip = async () => {
    const body = within(document.body);

    await userEvent.hover(await body.findByRole("button", { name: "Connected" }));
  };

  const showsCompactChip = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "Slack · Connected" }));
  };

  const tapPausedChip = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "Paused" }));
  };

  const hoverPausedChip = async () => {
    const body = within(document.body);

    await userEvent.hover(await body.findByRole("button", { name: "Paused" }));
  };
</script>

<Story name="Slack peer" args={{ state: "slack" }} />
<Story
  name="Compact Slack peer"
  args={{ state: "slack", compactConnection: true }}
  globals={phoneViewport}
  play={showsCompactChip}
/>
<Story name="Discord peer" args={{ state: "discord" }} />
<Story name="Paused Discord peer" args={{ state: "discord-paused" }} />
<Story name="Discord paused while the subscription lapsed" args={{ state: "discord-lapsed" }} />
<Story name="Revoked Discord peer" args={{ state: "discord-revoked" }} />
<Story name="Long Discord server name" args={{ state: "discord-long-names" }} />
<Story name="Reintersect peer" args={{ state: "reintersect" }} />
<Story name="Paused" args={{ state: "paused" }} />
<Story name="Disconnected" args={{ state: "disconnected" }} />
<Story name="Slack peer card" args={{ state: "slack" }} play={hoverChip} />
<Story name="Discord peer card" args={{ state: "discord" }} play={hoverChip} />
<Story name="Paused Discord peer card" args={{ state: "discord-paused" }} play={hoverPausedChip} />
<Story
  name="Long Discord server name card"
  args={{ state: "discord-long-names" }}
  play={hoverChip}
/>
<Story name="Reintersect peer card" args={{ state: "reintersect" }} play={hoverChip} />
<Story
  name="Paused card on a phone"
  args={{ state: "paused" }}
  globals={phoneViewport}
  play={tapPausedChip}
/>
<Story name="Loading shows the plain circle" args={{ state: "loading" }} />
<Story name="Error shows the plain circle" args={{ state: "error" }} />
<Story name="Not connected" args={{ state: "not-connected" }} />
