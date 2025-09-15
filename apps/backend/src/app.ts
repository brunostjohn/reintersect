import { Elysia } from "elysia";
import cors from "@elysiajs/cors";
import { createBatchResolver, BatchPluginConfig, transformPlugin } from "@ap0nia/eden/plugins";
import { captureException, close } from "@sentry/bun";
import { db, redis } from "@/db";
import { log } from "@/log";
import { betterAuthView } from "@/auth";
import { posthog } from "@/posthog";
import {
  teamHandle,
  teamMessageBoardPostHandle,
  memberHandle,
  teamMessageBoardPostCommentHandle,
  workspaceHandle,
  inviteHandle,
  onboardingHandle,
  orgHandle,
  messageHandle,
  searchHandle,
  peopleHandle,
  teamMessageBoardPostReactionHandle,
  assetHandle,
  zeroHandle,
} from "@/routes";
import { proxies } from "@/proxies";
import { dev } from "@/utils";
import { sentry } from "@/sentry";
import { serve, Client } from "@novu/framework/sveltekit";
import SuperJSON from "superjson";
import {
  newCircleAdminWorkflow,
  newCirclePostWorkflow,
  newPostReplyWorkflow,
} from "@/notifications";
import { prometheusPlugin } from "@/metrics";
import { openapi } from "@elysiajs/openapi";
import { fromTypes } from "@elysiajs/openapi/gen";
import { Resource } from "sst";

const {
  GET: novuGet,
  POST: novuPost,
  OPTIONS: novuOptions,
} = serve({
  workflows: [newCirclePostWorkflow, newCircleAdminWorkflow, newPostReplyWorkflow],
  client: new Client({
    secretKey: Resource.NOVU_SECRET_KEY.value,
  }),
});

const redisErrorHandler = (error: Error) => {
  captureException(error, {
    tags: {
      service: "redis",
    },
  });
  log.error(error, "Redis error");
};

export const app = new Elysia()
  .use(sentry())
  .use(
    openapi({
      enabled: dev,
      references: fromTypes("src/app.ts"),
      path: "/swagger",
    })
  )
  .use(
    prometheusPlugin({
      metricsPath: "/metrics",
      staticLabels: { service: "reintersect-api" },
      dynamicLabels: {
        userAgent: (ctx) => ctx.request.headers.get("user-agent") ?? "unknown",
      },
    })
  )
  .use(
    cors({
      origin: dev
        ? /http:\/\/(10\.3\.150\.142|localhost):(5|4)173/
        : /(.*\.reintersect\.com$)|(app:\/\/.*)/,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "SUBSCRIBE", "CALL"],
      credentials: true,
      preflight: true,
    })
  )
  .use(zeroHandle)
  .get("/novu/*", novuGet, { parse: () => 1, detail: { tags: ["Novu"] } })
  .post("/novu/*", novuPost, { parse: () => 1, detail: { tags: ["Novu"] } })
  .options("/novu/*", novuOptions, { parse: () => 1, detail: { tags: ["Novu"] } })
  .get("/novu", novuGet, { parse: () => 1, detail: { tags: ["Novu"] } })
  .post("/novu", novuPost, { parse: () => 1, detail: { tags: ["Novu"] } })
  .options("/novu", novuOptions, { parse: () => 1, detail: { tags: ["Novu"] } })
  .all("/auth/*", betterAuthView, { parse: () => 1, detail: { tags: ["Auth"] } })
  .on("start", async function start() {
    try {
      await db.$connect();
      redis.on("error", redisErrorHandler as any);
      log.info(
        {
          redisUrl: Resource.BackendRedis.host,
          redisHost: Resource.BackendRedis.host,
          redisPort: Resource.BackendRedis.port,
          dev,
        },
        "Starting up with"
      );
    } catch (e) {
      captureException(e);
      log.error(e, "Failed to connect to database or Redis");
      process.exit(1);
    }
  })
  .on("stop", async function stop() {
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
  .onError(function handleError(error) {
    if (error.code === "NOT_FOUND") {
      return new Response("Not Found", { status: 404 });
    }

    log.error(error.error, "An error occurred");
    captureException(error.error, {
      extra: {
        ...error,
      },
    });
    return new Response(error.toString());
  })
  .use(proxies)
  .use(
    transformPlugin({
      transformer: SuperJSON,
    })
  )
  .use((app) => {
    const batchConfig = {} satisfies BatchPluginConfig;
    const resolver = createBatchResolver(app, batchConfig);

    return app
      .get("/batch", resolver, { detail: { tags: ["Batch"] } })
      .post("/batch", resolver, { parse: () => null, detail: { tags: ["Batch"] } });
  })
  .get(
    "/healthz",
    async () => {
      try {
        await redis.ping();
        await db.$queryRaw`SELECT 1`;
        return "OK";
      } catch (e) {
        log.error({ e }, "Health check failed");
        return new Response("NOT OK", { status: 500 });
      }
    },
    { detail: { tags: ["Health"] } }
  )
  // .get("/", ({ redirect }) => redirect("https://app.reintersect.com"))

  .use(teamHandle)
  .use(teamMessageBoardPostHandle)
  .use(teamMessageBoardPostCommentHandle)
  .use(teamMessageBoardPostReactionHandle)
  .use(memberHandle)
  .use(workspaceHandle)
  .use(inviteHandle)
  .use(onboardingHandle)
  .use(orgHandle)
  .use(messageHandle)
  .use(peopleHandle)
  .use(searchHandle)
  .use(assetHandle);

export { type Auth } from "./auth";
export type App = typeof app;
