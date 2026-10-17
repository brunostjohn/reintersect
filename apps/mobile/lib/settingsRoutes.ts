import type { Href } from "expo-router";

const SETTINGS_ROUTES: Record<string, Extract<Href, string>> = {
  "/settings": "/settings",
  "/settings/profile": "/settings/profile",
  "/settings/preferences": "/settings/preferences",
  "/settings/notifications": "/settings/notifications",
  "/settings/mcp": "/settings/mcp",
  "/settings/public-links": "/settings/public-links",
  "/settings/developer/api-keys": "/settings/developer/api-keys",
  "/settings/agents": "/settings/agents",
  "/settings/agents/providers": "/settings/agents/providers",
  "/settings/agents/memory": "/settings/agents/memory",
  "/settings/agents/env-vars": "/settings/agents/env-vars",
  "/settings/agents/connectors": "/settings/agents/connectors",
  "/settings/agents/connections": "/settings/agents/connectors",
  "/settings/agents/connectors/add": "/settings/agents/connectors/add",
  "/settings/agents/connections/add": "/settings/agents/connectors/add",
  "/settings/workspace": "/settings/workspace",
  "/settings/workspace/profile": "/settings/profile",
  "/settings/workspace/members": "/settings/members",
  "/settings/workspace/invites": "/settings/members",
  "/settings/workspace/emoji": "/settings/emoji",
  "/settings/workspace/calls": "/settings/workspace/calls",
  "/settings/workspace/public-links": "/settings/workspace/public-links",
  "/settings/workspace/referrals": "/settings/referrals",
  "/settings/workspace/billing": "/settings/billing",
  "/settings/workspace/billing/subscribe": "/settings/billing",
  "/settings/workspace/integrations": "/settings/integrations",
  "/settings/workspace/agents": "/settings/agents/workspace",
  "/settings/workspace/agents/memory": "/settings/agents/workspace/memory",
  "/settings/workspace/agents/env-vars": "/settings/agents/workspace/env-vars",
  "/settings/workspace/agents/repositories": "/settings/agents/workspace/repositories",
  "/settings/workspace/agents/connectors": "/settings/agents/workspace/connectors",
  "/settings/workspace/agents/connectors/add": "/settings/agents/workspace/connectors/add",
  "/settings/workspace/connectors": "/settings/agents/workspace/connectors",
  "/settings/workspace/connectors/add": "/settings/agents/workspace/connectors/add",
};

const INVITES_PATH = "/settings/workspace/invites";

const SECTION_PARAM = "section";

const CIRCLE_INTEGRATION_PATH = /^\/settings\/circle\/([^/]+)\/integrations\/([^/]+)\/?$/;

const CIRCLE_WEBHOOKS_PATH = /^\/settings\/circle\/([^/]+)\/webhooks\/?$/;

const CIRCLE_SETTINGS_PATH =
  /^\/settings\/circle\/([^/]+)(?:\/(general|access|members|apps|emoji|integrations|memory|notifications|statuses))?\/?$/;

const WORKSPACE_INTEGRATION_PATH = /^\/settings\/workspace\/integrations\/([^/]+)\/?$/;

const circleSettingsRoute = (pathname: string): Href | null => {
  const integration = pathname.match(CIRCLE_INTEGRATION_PATH);
  if (integration) {
    return {
      pathname: "/circle/[slug]/settings/integrations/[provider]",
      params: { slug: integration[1], provider: integration[2] },
    };
  }

  const webhooks = pathname.match(CIRCLE_WEBHOOKS_PATH);
  if (webhooks) return `/circle/${webhooks[1]}/settings/apps` as Href;

  const settings = pathname.match(CIRCLE_SETTINGS_PATH);
  if (!settings) return null;
  const [, slug, section] = settings;
  return section
    ? (`/circle/${slug}/settings/${section}` as Href)
    : (`/circle/${slug}/settings` as Href);
};

const workspaceSettingsRoute = ({ pathname, search, hash }: URL): Href | null => {
  const path = pathname.replace(/\/$/, "");
  const target = SETTINGS_ROUTES[path];
  if (target === undefined) return null;

  const params = new URLSearchParams(search);
  if (path === INVITES_PATH) params.set("filter", "pending");
  const section = hash.slice(1);
  if (section) params.set(SECTION_PARAM, section);

  const query = params.toString();
  return (query === "" ? target : `${target}?${query}`) as Href;
};

export const settingsRoute = (url: URL): Href | null => {
  const circle = circleSettingsRoute(url.pathname);
  if (circle) return circle;

  const integration = url.pathname.match(WORKSPACE_INTEGRATION_PATH);
  if (integration) {
    return { pathname: "/settings/integrations/[provider]", params: { provider: integration[1] } };
  }

  return workspaceSettingsRoute(url);
};
