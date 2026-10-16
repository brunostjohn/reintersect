<script module lang="ts">
  import type { McpConnectionCardConnector } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Option } from "effect";
  import {
    STORY_CONNECTOR,
    STORY_CONNECTOR_LOOKALIKE,
  } from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
  import { mcpSignInOf } from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/mcpServerStatus";
  import McpConnectionCard from "./McpConnectionCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MCP connect card",
    component: McpConnectionCard,
  });

  const cardConnectorOf = (
    connector: typeof STORY_CONNECTOR | typeof STORY_CONNECTOR_LOOKALIKE,
  ): McpConnectionCardConnector => ({
    name: connector.name,
    appId: null,
    iconAssetId: null,
    ...Option.match(mcpSignInOf(connector), {
      onNone: () => ({}),
      onSome: (signIn) => ({ signIn }),
    }),
  });

  const LINEAR = cardConnectorOf(STORY_CONNECTOR);

  const LOOKALIKE = cardConnectorOf(STORY_CONNECTOR_LOOKALIKE);

  const APP_SERVER = { name: "Acme Deploys", appId: "app-story", iconAssetId: null };

  const PURPOSE = "file the checkout bug you described in the ENG team";

  const HREF = "https://api.reintersect.com/integrations/mcp/connect?connectorId=connector-story";
</script>

<Story name="Connect" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={LINEAR}
      purpose={PURPOSE}
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Sign-in on a different domain" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={LOOKALIKE}
      purpose={PURPOSE}
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Connect an app's server" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={APP_SERVER}
      purpose="check which deploys are waiting on you"
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Grant more access" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={LINEAR}
      purpose="close the issue once the fix ships"
      requiredScope="issues:write"
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Loading the server" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={undefined}
      purpose={PURPOSE}
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Server removed" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={undefined}
      missing
      purpose={PURPOSE}
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Someone else's turn" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={LINEAR}
      purpose={PURPOSE}
      canConnect={false}
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Back from connecting" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={LINEAR}
      purpose={PURPOSE}
      landing={{ kind: "connected" }}
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Back after it failed" asChild>
  <div
    class="border-card-foreground/15 bg-primary-foreground text-primary mx-auto max-w-xl rounded-3xl border p-2 shadow-lg"
  >
    <McpConnectionCard
      connector={LINEAR}
      purpose={PURPOSE}
      landing={{ kind: "failed", reason: "access-denied" }}
      canConnect
      connectHref={HREF}
      onCancel={() => undefined}
    />
  </div>
</Story>

<Story name="Inside a connector call" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <div class="bg-muted/40 rounded-xl p-1">
      <McpConnectionCard connector={LINEAR} purpose="" canConnect connectHref={HREF} />
    </div>
  </div>
</Story>
