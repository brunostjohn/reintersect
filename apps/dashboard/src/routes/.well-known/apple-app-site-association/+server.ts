import { json } from "@sveltejs/kit";

export const prerender = true;

const APPLE_TEAM_ID = "D4V6TYW959";
const APP_IDS = ["com.reintersect.mobile", "com.reintersect.mobile.staging"].map(
  (bundleIdentifier) => `${APPLE_TEAM_ID}.${bundleIdentifier}`,
);

const appleAppSiteAssociation = {
  applinks: {
    details: [
      {
        appIDs: APP_IDS,
        components: [
          { "/": "/" },
          { "/": "/circles/*" },
          { "/": "/people/*" },
          { "/": "/search" },
          { "/": "/agents" },
          { "/": "/agents/*" },
          { "/": "/auth", "?": { code: "?*" } },
          { "/": "/auth/accept-invite" },
          { "/": "/settings" },
          { "/": "/settings/profile" },
          { "/": "/settings/preferences" },
          { "/": "/settings/notifications" },
          { "/": "/settings/mcp" },
          { "/": "/settings/developer/api-keys" },
          { "/": "/settings/agents" },
          { "/": "/settings/agents/*" },
          { "/": "/settings/circle/*" },
          { "/": "/settings/workspace" },
          { "/": "/settings/workspace/*" },
          { "/": "/notifications" },
          { "/": "/notifications/*" },
        ],
      },
    ],
  },
};

export const GET = () => json(appleAppSiteAssociation);
