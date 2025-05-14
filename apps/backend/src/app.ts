import { Elysia } from "elysia";
import cors from "@elysiajs/cors";
import { edenPlugin } from "@ap0nia/eden-svelte-query/server";
import SuperJSON from "superjson";
import { captureException, close } from "@sentry/bun";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";
import { env } from "@/env";
import { posthog } from "./posthog";
import {
  teamHandle,
  teamMessageBoardPostHandle,
  memberHandle,
  teamMessageBoardPostCommentHandle,
  workspaceHandle,
  inviteHandle,
  onboardingHandle,
  orgHandle,
} from "./routes";

const redisErrorHandler = (error: Error) => {
  captureException(error, {
    tags: {
      service: "redis",
    },
  });
  log.error(error, "Redis error");
};

export const app = new Elysia()
  .use(
    cors({
      origin:
        env.NODE_ENV === "production"
          ? /.*\.reintersect\.com$/
          : /http:\/\/(10\.1\.9\.15|localhost):(5|4)173/,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    })
  )
  .all("/auth/*", betterAuthView)
  .on("start", async () => {
    try {
      await db.$connect();
      redis.on("error", redisErrorHandler);
    } catch (e) {
      captureException(e);
      log.error(e, "Failed to connect to database or Redis");
      process.exit(1);
    }
  })
  .on("stop", async () => {
    try {
      redis.off("error", redisErrorHandler);
      await redis.quit();
      await db.$disconnect();
      await close(2000);
      await posthog.shutdown();
    } catch (e) {
      captureException(e);
      log.error(e, "Failed to disconnect from database or Redis");
      process.exit(1);
    }
  })
  .onError((error) => {
    captureException(error);
    log.error(error.error, "An error occurred");
  })
  .all("/events/*", async ({ request }) => {
    const API_HOST = "eu.i.posthog.com";
    const ASSET_HOST = "eu-assets.i.posthog.com";
    const url = new URL(request.url);
    const hostname =
      url.pathname.startsWith("/events/static/") || url.pathname.startsWith("/events/array/")
        ? ASSET_HOST
        : API_HOST;

    const newUrl = `https://${hostname}${`${url.pathname.replace("/events", "")}${url.search}`}`;

    const headers = new Headers(request.headers);
    headers.set("host", hostname);
    const response = await fetch(newUrl, {
      method: request.method,
      headers,
      body: request.body,
    });

    const newHeaders = new Headers(response.headers);
    newHeaders.delete("Access-Control-Allow-Origin");
    if (url.pathname.endsWith("config") || url.pathname.endsWith("config.js")) {
      newHeaders.delete("Content-Encoding");
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  })
  .all("/envelope", async ({ request }) => {
    const headers = new Headers(request.headers);
    const body = await request.text();

    const remoteAddr = headers.get("Cf-Connecting-Ip") ?? headers.get("X-Forwarded-For");

    const parts = body.split("\n").map((part) => JSON.parse(part));
    const dsn = parts.find((part) => "dsn" in part && typeof part.dsn === "string")?.dsn;
    if (!dsn) {
      return new Response("No DSN found", { status: 400 });
    }

    const dsnParts = /https:\/\/(.*)@(.*)\/(.*)/.exec(dsn);
    if (!dsnParts) {
      return new Response("Invalid DSN", { status: 400 });
    }

    const dsnProjectId = dsnParts[3];
    const dsnReqUrl = dsnParts[2];
    // const dsnApiKey = dsnParts[1];

    const LEGIT_DOMAIN = "o4508829613686784.ingest.de.sentry.io";
    if (dsnReqUrl !== LEGIT_DOMAIN) {
      return new Response("Invalid DSN", { status: 400 });
    }

    const requestUrl = new URL(`https://${dsnReqUrl}/api/${dsnProjectId}/envelope/`);
    headers.set("host", requestUrl.host);
    headers.set("x-forwarded-for", remoteAddr ?? "");
    headers.set("content-type", "application/x-sentry-envelope");

    const response = await fetch(requestUrl, {
      method: "POST",
      headers,
      body,
    });

    const newHeaders = new Headers(response.headers);
    newHeaders.delete("Access-Control-Allow-Origin");

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  })
  .use(edenPlugin({ batch: { endpoint: "/batch" }, transformer: SuperJSON }))
  .get("/healthz", () => "OK")
  // .get("/", ({ redirect }) => redirect("https://app.reintersect.com"))
  .use(teamHandle)
  .use(teamMessageBoardPostHandle)
  .use(teamMessageBoardPostCommentHandle)
  .use(memberHandle)
  .use(workspaceHandle)
  .use(inviteHandle)
  .use(onboardingHandle)
  .use(orgHandle);

export { type Auth } from "./auth";
export type App = typeof app;
