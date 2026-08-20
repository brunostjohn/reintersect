import { Composio } from "@composio/core";

const BEARER_TOOLKITS = [
  {
    slug: "linear",
    envVar: "COMPOSIO_LINEAR_AUTH_CONFIG_ID",
    name: "Reintersect Linear (bearer)",
  },
  {
    slug: "github",
    envVar: "COMPOSIO_GITHUB_AUTH_CONFIG_ID",
    name: "Reintersect GitHub (bearer)",
  },
] as const;

type BearerToolkit = (typeof BEARER_TOOLKITS)[number];

const composio = new Composio({ apiKey: process.env.COMPOSIO_API_KEY });

const existing = await composio.authConfigs.list({});

const resolveAuthConfig = async ({ slug, name }: BearerToolkit) => {
  const match = existing.items?.find(
    (item) => item.toolkit?.slug === slug && item.authScheme === "BEARER_TOKEN",
  );

  if (match !== undefined) return { id: match.id, created: false };

  const created = await composio.authConfigs.create(slug, {
    type: "use_custom_auth",
    authScheme: "BEARER_TOKEN",
    name,
    credentials: {},
    isEnabledForToolRouter: true,
  });

  return { id: created.id, created: true };
};

const resolved = await Promise.all(
  BEARER_TOOLKITS.map(async (toolkit) => ({ toolkit, ...(await resolveAuthConfig(toolkit)) })),
);

for (const { toolkit, id, created } of resolved) {
  console.log(`${toolkit.envVar}=${id} ${created ? "(created)" : "(reused)"}`);
}
