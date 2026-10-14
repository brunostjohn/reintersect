import type { Href } from "expo-router";
import {
  parseDecisionPermalinkHash,
  parsePermalinkHash,
} from "@reintersect/effect/schema/replyPermalink";
import { parseVideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { Option } from "effect";
import { authRedirectRoute } from "@/lib/authRoutes";
import { DASHBOARD_URL } from "@/lib/constants";

const SETTINGS_ROUTES: Record<string, Href> = {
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
  "/settings/workspace/profile": "/settings/workspace-profile",
  "/settings/workspace/members": "/settings/members",
  "/settings/workspace/invites": "/settings/invites",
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

const RECAP_PARAMS = ["pane", "segment", "message", "source"] as const;

const WEB_ONLY_PATHS = [
  /^\/settings\/circle\/[^/]+\/connections\/?$/,
  /^\/settings\/workspace\/imports\/?$/,
];

const isWebOnlyPath = (pathname: string) =>
  WEB_ONLY_PATHS.some((pattern) => pattern.test(pathname));

export const trustedRedirectUrl = (redirectUrl: string | null | undefined) => {
  if (!redirectUrl) return null;
  const localOrigin = "https://reintersect.invalid";
  const url = (() => {
    try {
      return new URL(redirectUrl, localOrigin);
    } catch {
      return null;
    }
  })();
  if (!url) return null;
  if (
    ![localOrigin, new URL(DASHBOARD_URL).origin, "https://app.reintersect.com"].includes(
      url.origin,
    )
  )
    return null;
  return url;
};

export const webHandoffUrl = (path: string | undefined) => {
  const url = trustedRedirectUrl(path);
  if (!(url && isWebOnlyPath(url.pathname))) return null;
  return new URL(`${url.pathname}${url.search}`, DASHBOARD_URL).toString();
};

const circleRoute = (url: URL): Href | null => {
  const circle = url.pathname.match(/^\/circles\/([^/]+)\/?$/);
  if (!circle) return null;
  if (url.searchParams.get("connected") !== "1") return `/circle/${circle[1]}`;
  return { pathname: "/circle/[slug]", params: { connected: "1", slug: circle[1] } };
};

const callRecapRoute = (url: URL): Href | null => {
  const call = url.pathname.match(
    /^\/circles\/[^/]+\/conversation\/([^/]+)\/call\/([^/]+)(\/summary)?\/?$/,
  );
  if (!call) return null;
  const [, postId, callId, summary] = call;
  if (!summary) return { pathname: "/conversation/[id]", params: { id: postId, call: callId } };
  const recapParams = Object.fromEntries(
    RECAP_PARAMS.flatMap((key) => {
      const value = url.searchParams.get(key);
      return value === null ? [] : [[key, value] as const];
    }),
  );
  return { pathname: "/call/[callId]/summary", params: { ...recapParams, callId } };
};

export const redirectUrlToRoute = (redirectUrl: string | null | undefined): Href | null => {
  const url = trustedRedirectUrl(redirectUrl);
  if (!url) return null;
  const { pathname, hash } = url;
  const moment = Option.getOrUndefined(parseVideoMomentSearch(url.searchParams));

  if (moment) {
    return {
      pathname: "/video/[id]",
      params: { id: moment.fileUploadId, timeMs: String(moment.timeMs) },
    };
  }

  const callRoute = callRecapRoute(url);
  if (callRoute) return callRoute;

  const conversation = pathname.match(/^\/circles\/[^/]+\/conversation\/([^/]+)\/?$/);
  if (conversation) {
    const target = parsePermalinkHash(hash);
    const reply = target?.kind === "reply" || target?.kind === "subreply" ? target : null;
    const asset = target?.kind === "asset" ? target : null;
    const decisionId = parseDecisionPermalinkHash(hash);
    const call = url.searchParams.get("call");
    return {
      pathname: "/conversation/[id]",
      params: {
        id: conversation[1],
        ...((reply || asset?.replyId) && { replyId: reply?.replyId ?? asset?.replyId }),
        ...((reply?.kind === "subreply" || asset?.parentReplyId) && {
          parentReplyId: reply?.kind === "subreply" ? reply.parentReplyId : asset?.parentReplyId,
        }),
        ...(decisionId && { decisionId }),
        ...(asset && { assetId: asset.fileUploadId }),
        ...(asset?.page && { assetPage: String(asset.page) }),
        ...(call && { call }),
      },
    };
  }

  const agent = pathname.match(/^\/agents\/([^/]+)\/?$/);
  if (agent && agent[1] !== "all") {
    const target = parsePermalinkHash(hash);
    return {
      pathname: "/agent/[id]",
      params: {
        id: agent[1],
        ...(target?.kind === "agentMessage" && { messageId: target.messageId }),
      },
    };
  }
  if (pathname === "/agents" || pathname === "/agents/all") return "/(app)/(tabs)/(agents)";

  const appStreams = pathname.match(/^\/circles\/([^/]+)\/app-streams\/?$/);
  if (appStreams) {
    const stream = url.searchParams.get("stream");
    return {
      pathname: "/circle/[slug]/app-streams",
      params: {
        slug: appStreams[1],
        ...(stream && { stream }),
        ...(url.searchParams.get("scope") === "all" && { scope: "all" }),
      },
    };
  }

  const chatArchive = pathname.match(/^\/circles\/([^/]+)\/(slack|discord)\/?$/);
  if (chatArchive) {
    const [, slug, provider] = chatArchive;
    const target = parsePermalinkHash(hash);
    const params = { slug, ...(target?.kind === "message" && { message: target.messageId }) };
    return provider === "discord"
      ? { pathname: "/circle/[slug]/discord", params }
      : { pathname: "/circle/[slug]/slack", params };
  }

  if (isWebOnlyPath(pathname)) {
    return { pathname: "/web", params: { path: `${pathname}${url.search}` } };
  }

  const circleIntegration = pathname.match(
    /^\/settings\/circle\/([^/]+)\/integrations\/([^/]+)\/?$/,
  );
  if (circleIntegration) {
    return {
      pathname: "/circle/[slug]/settings/integrations/[provider]",
      params: { slug: circleIntegration[1], provider: circleIntegration[2] },
    };
  }

  const circleWebhooks = pathname.match(/^\/settings\/circle\/([^/]+)\/webhooks\/?$/);
  if (circleWebhooks) return `/circle/${circleWebhooks[1]}/settings/apps` as Href;

  const circleSettings = pathname.match(
    /^\/settings\/circle\/([^/]+)(?:\/(general|access|members|apps|emoji|integrations|memory|notifications))?\/?$/,
  );
  if (circleSettings) {
    const [, slug, section] = circleSettings;
    return section
      ? (`/circle/${slug}/settings/${section}` as Href)
      : (`/circle/${slug}/settings` as Href);
  }

  const circle = circleRoute(url);
  if (circle) return circle;

  const person = pathname.match(/^\/people\/([^/]+)\/?$/);
  if (person) {
    const target = parsePermalinkHash(hash);
    return {
      pathname: "/person/[id]",
      params: { id: person[1], ...(target?.kind === "message" && { messageId: target.messageId }) },
    };
  }

  const workspaceIntegration = pathname.match(/^\/settings\/workspace\/integrations\/([^/]+)\/?$/);
  if (workspaceIntegration) {
    return {
      pathname: "/settings/integrations/[provider]",
      params: { provider: workspaceIntegration[1] },
    };
  }

  const settingsRoute = SETTINGS_ROUTES[pathname.replace(/\/$/, "")];
  if (settingsRoute) {
    const toolkitSlug = url.searchParams.get("toolkitSlug");
    if (toolkitSlug && typeof settingsRoute === "string" && settingsRoute.includes("connectors")) {
      return `${settingsRoute}?toolkitSlug=${encodeURIComponent(toolkitSlug)}` as Href;
    }
    return settingsRoute;
  }

  const authRoute = authRedirectRoute(pathname);
  if (authRoute) return authRoute;

  if (pathname === "/notifications" || pathname.startsWith("/notifications/"))
    return "/(app)/(tabs)/(inbox)";
  if (pathname === "/search") return "/(app)/(tabs)/(search)/search";
  if (pathname === "/") return "/(app)/(tabs)/(home)";

  return null;
};
