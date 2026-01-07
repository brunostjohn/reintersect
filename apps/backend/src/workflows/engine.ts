import { BunClusterSocket, BunFileSystem } from "@effect/platform-bun";
import { ClusterWorkflowEngine } from "@effect/cluster";
import { PgClient } from "@effect/sql-pg";
import { Layer, Redacted, Effect } from "effect";
import { Resource } from "@/resource";
import { AddCommentToMeilisearchLayer } from "./addCommentToMeilisearch";
import { MeilisearchService, PosthogService, S3Service, LivePrismaLayer } from "@/services";
import { LoggerLayer } from "@/log";
import { SqlClient } from "@effect/sql";
import { Reactivity } from "@effect/experimental";
import { PrismaService } from "@reintersect/database";
import { effectOpenTelemetry } from "@/sentry";

const sqlLayer = Layer.scoped(
  SqlClient.SqlClient,
  Effect.gen(function* () {
    const resource = yield* Resource;
    const db = yield* resource.get("BackendDatabase");

    return yield* PgClient.make({
      database: "effect_cluster",
      username: Redacted.value(db).username,
      password: Redacted.make(Redacted.value(db).password),
      host: Redacted.value(db).host,
      port: Redacted.value(db).port,
    });
  })
).pipe(Layer.provide(Reactivity.layer), Layer.provide(Resource.Default));

export const WorkflowEngineClientLayer = ClusterWorkflowEngine.layer.pipe(
  Layer.provideMerge(
    BunClusterSocket.layer({ storage: "sql", clientOnly: true }).pipe(Layer.provide(sqlLayer))
  )
);

export const WorkflowEngineLayer = ClusterWorkflowEngine.layer.pipe(
  Layer.provideMerge(
    BunClusterSocket.layer({
      storage: "sql",
    }).pipe(Layer.provide(sqlLayer))
  ),
  Layer.provideMerge(
    Layer.mergeAll(
      Resource.Default,
      LoggerLayer,
      PrismaService.Default.pipe(
        Layer.provide(LivePrismaLayer.pipe(Layer.provide(Resource.Default)))
      ),
      LivePrismaLayer.pipe(Layer.provide(Resource.Default)),
      MeilisearchService.Default,
      PosthogService.Default,
      S3Service.Default,
      BunFileSystem.layer,
      effectOpenTelemetry
    )
  )
);

const WorkflowsLayer = Layer.mergeAll(AddCommentToMeilisearchLayer);

export const EnvLayer = WorkflowsLayer.pipe(Layer.provide(WorkflowEngineLayer));

export const RunnerLayer = WorkflowsLayer.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      WorkflowEngineClientLayer,
      Resource.Default,
      LoggerLayer,
      PrismaService.Default.pipe(
        Layer.provide(LivePrismaLayer.pipe(Layer.provide(Resource.Default)))
      ),
      LivePrismaLayer.pipe(Layer.provide(Resource.Default)),
      MeilisearchService.Default,
      PosthogService.Default,
      BunFileSystem.layer,
      effectOpenTelemetry
    )
  )
);
