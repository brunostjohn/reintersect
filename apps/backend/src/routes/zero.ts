import { Elysia } from "elysia";
import { handleQueryRequest } from "@rocicorp/zero/server";
import { mustGetQuery } from "@rocicorp/zero";
import { ZQLDatabase, PostgresJSConnection } from "@rocicorp/zero/pg";
import { PushProcessor } from "@/zero/pushProcessor";
import { queries, schema } from "@/zeroSchema";
import postgres from "postgres";
import { withValidation, type ReadonlyJSONValue } from "@rocicorp/zero";
import { Resource } from "sst";
import { auth } from "@/auth";
import { createServerMutators } from "@/zero/mutations/server";
import { startSpan } from "@sentry/opentelemetry";

const processor = new PushProcessor(
  new ZQLDatabase(
    new PostgresJSConnection(
      postgres(
        `postgres://${Resource.BackendDatabase.username}:${Resource.BackendDatabase.password}@${Resource.BackendDatabase.host}:${Resource.BackendDatabase.port}/${Resource.BackendDatabase.database}`
      )
    ),
    schema
  )
);

export type SessionContext = { memberId: string; orgId: string; userId: string };

// Build a map of queries with validation by name.
const validated = Object.fromEntries(queries.map((q) => [q.queryName, withValidation(q)]));

function getQuery(session: SessionContext, name: string, args: readonly ReadonlyJSONValue[]) {
  const q = validated[name];
  if (!q) {
    throw new Error(`No such query: ${name}`);
  }
  return {
    // First param is the context for contextful queries.
    // `args` are validated using the `parser` you provided with
    // the query definition.
    query: q(session, ...args),
  };
}

export const zeroHandle = new Elysia({ prefix: "/zero" })
  .post(
    "/push",
    async ({ request }) => {
      const { session, user } = (await auth.api.getSession({ headers: request.headers })) ?? {
        session: null,
        user: null,
      };

      if (!session || !user) {
        return new Response("Unauthorized", { status: 401 });
      }

      const zeroSession = {
        memberId: session.activeMemberId,
        orgId: session.activeOrganizationId,
        userId: user.id,
      };

      const result = await startSpan(
        { name: "zero-process-push", op: "zero.push" },
        async () =>
          await processor.process(
            await startSpan({ name: "zero-create-mutators", op: "zero.mutate" }, () =>
              createServerMutators(zeroSession)
            ),
            request
          )
      );

      return result;
    },
    {
      detail: {
        tags: ["Zero"],
      },
      parse: () => 1,
    }
  )
  .post(
    "/queries",
    async ({ request }) => {
      const { session, user } = (await auth.api.getSession({ headers: request.headers })) ?? {
        session: null,
        user: null,
      };

      if (!session || !user) {
        return new Response("Unauthorized", { status: 401 });
      }

      const zeroSession = {
        memberId: session.activeMemberId,
        orgId: session.activeOrganizationId,
        userId: user.id,
      };

      const res = startSpan(
        { name: "zero-handle-queries", op: "zero.queries" },
        async () =>
          await handleQueryRequest(
            (name, args) =>
              startSpan({ name: `QUERY ${name}`, op: "zero.query" }, () => {
                const query = startSpan({ name: `QUERY ${name}`, op: "zero.query.getQuery" }, () =>
                  mustGetQuery(queries, name)
                );

                return startSpan({ name: `QUERY ${name}`, op: "zero.query.render" }, () =>
                  query.fn({ args, ctx: zeroSession })
                );
              }),
            schema,
            request
          )
      );
      return res;
    },
    {
      detail: {
        tags: ["Zero"],
      },
      parse: () => 1,
    }
  );
