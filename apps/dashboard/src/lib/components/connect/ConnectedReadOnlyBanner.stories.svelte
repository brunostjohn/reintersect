<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ConnectedCirclePlayground from "./ConnectedCirclePlayground.svelte";
  import ConnectedReadOnlyBanner from "./ConnectedReadOnlyBanner.svelte";

  const ENDED_AT = Date.UTC(2026, 8, 20, 12);

  const peers = (
    own: { status: string; statusReason: string | null },
    host: { status: string; statusReason: string | null } = {
      status: "active",
      statusReason: null,
    },
  ) => [
    { id: "peer-host", kind: "reintersect" as const, role: "host" as const, ...host },
    { id: "peer-own", kind: "reintersect" as const, role: "peer" as const, ...own },
  ];

  const convertedPeers = (
    own: { status: string; statusReason: string | null },
    chat: "slack" | "discord",
  ) => [
    ...peers(own),
    { id: "peer-chat", kind: chat, role: "peer" as const, status: "active", statusReason: null },
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Read-only banner",
    component: ConnectedCirclePlayground,
  });
</script>

<Story name="Disconnected copy" args={{ state: "disconnected" }} />
<Story name="Host circle deleted" args={{ state: "host-gone" }} />
<Story name="Loading shows no banner" args={{ state: "loading" }} />
<Story name="Error shows no banner" args={{ state: "error" }} />
<Story name="Live connection shows no banner" args={{ state: "slack" }} />

<Story
  asChild
  name="Copy when they disconnected"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^Disconnected by Northwind on .+\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Northwind"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={peers({ status: "disconnected", statusReason: "disconnected_by_host" })}
  />
</Story>

<Story
  asChild
  name="Copy when you disconnected"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^You disconnected from Northwind on .+\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Northwind"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={peers({ status: "disconnected", statusReason: "disconnected_by_peer" })}
  />
</Story>

<Story
  asChild
  name="Copy when you stayed in Slack"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^You chose to stay in Slack on .+\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Northwind"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={convertedPeers({ status: "disconnected", statusReason: "stayed_on_chat" }, "slack")}
  />
</Story>

<Story
  asChild
  name="Copy when you stayed on Discord"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^On .+, you chose to stay on Discord\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Northwind"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={convertedPeers({ status: "disconnected", statusReason: "stayed_on_chat" }, "discord")}
  />
</Story>

<Story
  asChild
  name="Copy when nobody chose in time"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^Nobody chose by .+, so the conversation stayed in Slack\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Northwind"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={convertedPeers({ status: "disconnected", statusReason: "transition_expired" }, "slack")}
  />
</Story>

<Story
  asChild
  name="Copy when they removed the circle"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^Globex removed the shared circle on .+\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Globex"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={peers(
      { status: "active", statusReason: null },
      { status: "gone", statusReason: "circle_deleted" },
    )}
  />
</Story>

<Story
  asChild
  name="Copy when access was revoked"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      /^Your connection with Acme ended on .+\. This copy is read-only\.$/,
    );
  }}
>
  <ConnectedReadOnlyBanner
    workspace="Acme"
    since={ENDED_AT}
    ownPeerId="peer-own"
    peers={peers({ status: "revoked", statusReason: "subscription_lapsed" })}
  />
</Story>
