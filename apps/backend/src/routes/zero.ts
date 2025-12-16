import { Elysia } from "elysia";
import { handleMutateRequest, handleQueryRequest } from "@rocicorp/zero/server";
import { mustGetMutator, mustGetQuery } from "@rocicorp/zero";
import { zeroPostgresJS } from "@rocicorp/zero/pg";
import { queries, schema } from "@/zeroSchema";
import postgres from "postgres";
import { Resource } from "sst";
import { auth } from "@/auth";
import { serverMutators } from "@/zero/mutations/server";
import { startSpan } from "@sentry/opentelemetry";
import { log } from "@/log";

const sql = postgres(
  `postgres://${Resource.BackendDatabase.username}:${Resource.BackendDatabase.password}@${Resource.BackendDatabase.host}:${Resource.BackendDatabase.port}/${Resource.BackendDatabase.database}`
);
const dbProvider = zeroPostgresJS(schema, sql);

export type SessionContext = { memberId: string; orgId: string; userId: string };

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
          await handleMutateRequest(
            dbProvider,
            (transact) =>
              transact(async (tx, name, args) => {
                const mutator = startSpan(
                  { name: `MUTATE ${name}`, op: "zero.mutate.findMutator" },
                  () => mustGetMutator(serverMutators, name)
                );

                try {
                  return startSpan({ name: `MUTATE ${name}`, op: "zero.mutate.runMutator" }, () =>
                    mutator.fn({
                      args,
                      tx,
                      ctx: zeroSession,
                    })
                  );
                } catch (error) {
                  log.error({ error, name, args }, "Error processing mutation");
                  throw error;
                }
              }),
            request
          )
      );

      // const result = await startSpan(
      //   { name: "zero-process-push", op: "zero.push" },
      //   async () =>
      //     await processor.process(
      //       await startSpan({ name: "zero-create-mutators", op: "zero.mutate" }, () =>
      //         createServerMutators(zeroSession)
      //       ),
      //       request
      //     )
      // );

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
