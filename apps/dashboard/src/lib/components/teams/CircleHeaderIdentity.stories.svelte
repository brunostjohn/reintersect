<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConnectedCirclePlayground from "$lib/components/connect/ConnectedCirclePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Header identity",
    component: ConnectedCirclePlayground,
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
    args: { description: "Launch coordination with the Rocicorp team." },
  });

  const phoneViewport = { viewport: { value: "phone390", isRotated: false } };
</script>

<Story name="Circle" args={{ state: "plain" }} />
<Story name="Live Slack connection" args={{ state: "slack" }} />
<Story name="Live Reintersect connection" args={{ state: "reintersect" }} />
<Story name="Paused" args={{ state: "paused" }} />
<Story name="Disconnected copy" args={{ state: "disconnected" }} />
<Story name="Host removed the circle" args={{ state: "host-gone" }} />
<Story name="Revoked" args={{ state: "revoked" }} />
<Story name="Never connected, admin" args={{ state: "not-connected" }} />
<Story name="Never connected, member" args={{ state: "not-connected", canManage: false }} />
<Story name="Loading the connection" args={{ state: "loading" }} />
<Story name="Connection failed to load" args={{ state: "error" }} />
<Story name="Long names" args={{ state: "long-names" }} />
<Story name="Apps section" args={{ state: "slack", section: true }} />
<Story name="Without a description" args={{ state: "slack", description: undefined }} />
<Story name="Phone, circle" args={{ state: "plain" }} globals={phoneViewport} />
<Story name="Phone, live Slack connection" args={{ state: "slack" }} globals={phoneViewport} />
<Story name="Phone, long names" args={{ state: "long-names" }} globals={phoneViewport} />
<Story name="Phone, paused" args={{ state: "paused" }} globals={phoneViewport} />
<Story name="Phone, disconnected copy" args={{ state: "disconnected" }} globals={phoneViewport} />
<Story name="Phone, never connected" args={{ state: "not-connected" }} globals={phoneViewport} />
<Story
  name="Phone, live Reintersect connection"
  args={{ state: "reintersect" }}
  globals={phoneViewport}
/>
<Story
  name="Phone, apps section"
  args={{ state: "slack", section: true, guide: true }}
  globals={phoneViewport}
/>
<Story
  name="Title centre guide, Reintersect connection"
  args={{ state: "reintersect", guide: true }}
/>
<Story name="Title centre guide, Slack connection" args={{ state: "slack", guide: true }} />
<Story name="Title centre guide, paused" args={{ state: "paused", guide: true }} />
<Story name="Title centre guide, never connected" args={{ state: "not-connected", guide: true }} />
<Story
  name="Title centre guide, apps section"
  args={{ state: "slack", section: true, guide: true }}
/>
