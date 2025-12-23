import { BunClusterSocket } from "@effect/platform-bun";
import { ClusterWorkflowEngine } from "@effect/cluster";
import { PgClient } from "@effect/sql-pg";
import { Layer, Redacted } from "effect";

export const WorkflowEngineLayer = ClusterWorkflowEngine.layer.pipe(
  Layer.provideMerge(BunClusterSocket.layer()),
  Layer.provideMerge(
    PgClient.layer({
      database: "effect_cluster",
      username: "cluster",
      password: Redacted.make("cluster"),
    })
  )
);
