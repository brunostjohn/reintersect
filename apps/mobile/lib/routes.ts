import type { PermalinkPathTarget } from "@reintersect/effect/schema/permalinkUrls";
import type { Href } from "expo-router";
import {
  CIRCLE_VIEWS,
  circleViewPath,
  parsePermalinkPath,
} from "@reintersect/effect/schema/permalinkUrls";
import {
  parseDecisionPermalinkHash,
  parsePermalinkHash,
} from "@reintersect/effect/schema/replyPermalink";
import { parseVideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { Array, Option } from "effect";
import { authRedirectRoute } from "@/lib/authRoutes";
import { DASHBOARD_URL } from "@/lib/constants";
import { settingsRoute } from "@/lib/settingsRoutes";

const RECAP_PARAMS = ["pane", "segment", "message", "source"] as const;

const ACTIVITY_PARAMS = ["item", "subject", "focus", "filter", "tab", "from"] as const;

const CIRCLE_PANE_PARAM = "c";

const INBOX_TAB = "/(app)/(tabs)/(inbox)";

const STATIC_ROUTES: Record<string, Href> = {
  "/": "/(app)/(tabs)/(home)",
  "/agents": "/(app)/(tabs)/(agents)",
  "/agents/all": "/(app)/(tabs)/(agents)",
  "/people/all": "/people-all",
  "/search": "/(app)/(tabs)/(search)/search",
  "/drafts": "/drafts",
  "/notifications": INBOX_TAB,
};

const DM_CALL_PATH = /^\/people\/([^/]+)\/call\/([^/]+)(\/summary)?\/?$/;

const CIRCLE_VIEW_PATH = /^\/circles\/([^/]+)\/[^/]+\/?$/;

const CHAT_ARCHIVE_PATH = /^\/circles\/([^/]+)\/(slack|discord)\/?$/;

const WEB_ONLY_PATHS = [
  /^\/settings\/circle\/[^/]+\/connections\/?$/,
  /^\/settings\/workspace\/imports\/?$/,
  /^\/stories\/?$/,
  /^\/stories\/[^/]+\/?$/,
];

const isWebOnlyPath = (pathname: string) =>
  WEB_ONLY_PATHS.some((pattern) => pattern.test(pathname));

export const webHandoffRoute = (path: string): Href => ({ pathname: "/web", params: { path } });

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

const pickParams = (url: URL, keys: ReadonlyArray<string>) =>
  Object.fromEntries(
    keys.flatMap((key) => {
      const value = url.searchParams.get(key);
      return value === null ? [] : [[key, value] as const];
    }),
  );

const withQuery = (path: string, params: Record<string, string>) => {
  const query = new URLSearchParams(params).toString();
  return (query === "" ? path : `${path}?${query}`) as Href;
};

const paneRoute = (url: URL): Href | null => {
  const postId = url.searchParams.get(CIRCLE_PANE_PARAM);
  return postId ? { pathname: "/conversation/[id]", params: { id: postId } } : null;
};

const circleChatRoute = (url: URL, slug: string): Href => {
  const pane = paneRoute(url);
  if (pane) return pane;
  const target = parsePermalinkHash(url.hash);
  const message = target?.kind === "chatMessage" ? target.messageId : undefined;
  const connected = url.searchParams.get("connected") === "1";
  if (!(message || connected)) return `/circle/${slug}`;
  return {
    pathname: "/circle/[slug]",
    params: { slug, ...(message && { message }), ...(connected && { connected: "1" }) },
  };
};

const conversationRoute = (url: URL, postId: string): Href => {
  const target = parsePermalinkHash(url.hash);
  const reply = target?.kind === "reply" || target?.kind === "subreply" ? target : null;
  const asset = target?.kind === "asset" ? target : null;
  const decisionId = parseDecisionPermalinkHash(url.hash);
  const call = url.searchParams.get("call");
  return {
    pathname: "/conversation/[id]",
    params: {
      id: postId,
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
};

const personRoute = (url: URL, personId: string): Href => {
  const target = parsePermalinkHash(url.hash);
  return {
    pathname: "/person/[id]",
    params: { id: personId, ...(target?.kind === "message" && { message: target.messageId }) },
  };
};

const agentRoute = (url: URL, conversationId: string): Href => {
  const target = parsePermalinkHash(url.hash);
  return {
    pathname: "/agent/[id]",
    params: {
      id: conversationId,
      ...(target?.kind === "agentMessage" && { messageId: target.messageId }),
    },
  };
};

type CircleCallTarget = Extract<PermalinkPathTarget, { kind: "call" | "callRecap" }>;

const circleCallRoute = (url: URL, { kind, postId, callId }: CircleCallTarget): Href =>
  kind === "call"
    ? { pathname: "/conversation/[id]", params: { id: postId, call: callId } }
    : { pathname: "/call/[callId]/summary", params: { ...pickParams(url, RECAP_PARAMS), callId } };

const permalinkPathRoute = (url: URL): Href | null => {
  const target = parsePermalinkPath(url.pathname);
  if (target === undefined) return null;
  if (target.kind === "person") return personRoute(url, target.personId);
  if (target.kind === "circle") return circleChatRoute(url, target.teamSlug);
  if (target.kind === "conversation") return conversationRoute(url, target.postId);
  if (target.kind === "agentConversation") return agentRoute(url, target.conversationId);
  if (target.kind === "story") return webHandoffRoute(`${url.pathname}${url.search}`);
  return circleCallRoute(url, target);
};

const dmCallRoute = (url: URL): Href | null => {
  const call = url.pathname.match(DM_CALL_PATH);
  if (!call) return null;
  const [, personId, callId, summary] = call;
  const path = `/person/${personId}/call/${callId}`;
  return summary ? withQuery(`${path}/summary`, pickParams(url, RECAP_PARAMS)) : (path as Href);
};

const appStreamsRoute = (url: URL, slug: string): Href => {
  const stream = url.searchParams.get("stream");
  return {
    pathname: "/circle/[slug]/app-streams",
    params: {
      slug,
      ...(stream && { stream }),
      ...(url.searchParams.get("scope") === "all" && { scope: "all" }),
    },
  };
};

const circleViewRoute = (url: URL): Href | null => {
  const slug = url.pathname.match(CIRCLE_VIEW_PATH)?.[1];
  if (slug === undefined) return null;
  const pathname = url.pathname.replace(/\/$/, "");
  const view = Option.getOrUndefined(
    Array.findFirst(
      CIRCLE_VIEWS,
      (candidate) => circleViewPath({ teamSlug: slug, view: candidate }) === pathname,
    ),
  );
  if (view === undefined) return null;
  const pane = paneRoute(url);
  if (pane) return pane;
  if (view === "apps") return appStreamsRoute(url, slug);
  return pathname.replace(/^\/circles\//, "/circle/") as Href;
};

const chatArchiveRoute = (url: URL): Href | null => {
  const archive = url.pathname.match(CHAT_ARCHIVE_PATH);
  if (!archive) return null;
  const [, slug, provider] = archive;
  const target = parsePermalinkHash(url.hash);
  const params = { slug, ...(target?.kind === "message" && { message: target.messageId }) };
  return provider === "discord"
    ? { pathname: "/circle/[slug]/discord", params }
    : { pathname: "/circle/[slug]/slack", params };
};

const listRoute = (url: URL): Href | null => {
  if (url.pathname.replace(/\/$/, "") !== "/circles/all") return null;
  return url.searchParams.get("external") === "true"
    ? { pathname: "/circles-all", params: { external: "true" } }
    : "/circles-all";
};

const staticRoute = (url: URL): Href | null => {
  const pathname = url.pathname === "/" ? "/" : url.pathname.replace(/\/$/, "");
  if (pathname === "/activity") {
    return { pathname: INBOX_TAB, params: pickParams(url, ACTIVITY_PARAMS) };
  }
  if (pathname.startsWith("/notifications/")) return INBOX_TAB;
  return STATIC_ROUTES[pathname] ?? authRedirectRoute(url.pathname);
};

export const redirectUrlToRoute = (redirectUrl: string | null | undefined): Href | null => {
  const url = trustedRedirectUrl(redirectUrl);
  if (!url) return null;
  const moment = Option.getOrUndefined(parseVideoMomentSearch(url.searchParams));

  if (moment) {
    return {
      pathname: "/video/[id]",
      params: { id: moment.fileUploadId, timeMs: String(moment.timeMs) },
    };
  }

  if (isWebOnlyPath(url.pathname)) return webHandoffRoute(`${url.pathname}${url.search}`);

  return (
    listRoute(url) ??
    staticRoute(url) ??
    dmCallRoute(url) ??
    permalinkPathRoute(url) ??
    circleViewRoute(url) ??
    chatArchiveRoute(url) ??
    settingsRoute(url)
  );
};
