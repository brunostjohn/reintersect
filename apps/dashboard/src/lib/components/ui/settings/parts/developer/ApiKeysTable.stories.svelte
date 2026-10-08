<script module lang="ts">
  import type { ApiKeyTableSource } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ApiKeysTable from "./ApiKeysTable.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/API keys",
    component: ApiKeysTable,
    parameters: { layout: "padded" },
  });

  const API_KEYS: ApiKeyTableSource[] = [
    {
      id: "deploy",
      name: "Deployments",
      access: "readWrite",
      enabled: true,
      prefix: "rei_",
      lastRequest: null,
    },
    {
      id: "reports",
      name: "Reporting",
      access: "read",
      enabled: true,
      prefix: "rei_",
      lastRequest: "2026-10-01T12:00:00Z",
    },
    { id: "retired", name: "Retired integration", access: "read", enabled: false, prefix: "rei_" },
    {
      id: "expired",
      name: "Temporary access",
      access: "read",
      enabled: true,
      expiresAt: "2020-01-01T00:00:00Z",
      prefix: "rei_",
    },
  ];
</script>

<Story name="Loading" args={{ apiKeys: [], loading: true }} />
<Story name="Error" args={{ apiKeys: [], error: new Error("offline") }} />
<Story name="Empty" args={{ apiKeys: [] }} />
<Story name="Populated" args={{ apiKeys: API_KEYS }} />
<Story
  name="Long names"
  args={{ apiKeys: [{ ...API_KEYS[0], name: "Production deployment integration for the customer success workspace with an exceptionally long descriptive name" }] }}
/>
<Story
  name="Mobile"
  parameters={{ viewport: { defaultViewport: "mobile1" } }}
  args={{ apiKeys: API_KEYS }}
/>
<Story
  name="Revoke failure"
  args={{ apiKeys: API_KEYS, onRevoke: () => { throw new Error("offline"); } }}
/>
