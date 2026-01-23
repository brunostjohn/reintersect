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
import { captureException } from "@sentry/node";
import { validatePaid } from "@/utils";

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

      // @ts-expect-error - session.activeOrganizationId does in fact exist
      const unpaid = await validatePaid(session.activeOrganizationId);
      if (unpaid) return unpaid;

      const zeroSession = {
        // @ts-expect-error - session.activeOrganizationId does exist
        memberId: session.activeMemberId,
        // @ts-expect-error - session.activeOrganizationId does exist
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
                  const res = await startSpan(
                    { name: `MUTATE ${name}`, op: "zero.mutate.runMutator" },
                    () =>
                      mutator.fn({
                        args,
                        tx,
                        ctx: zeroSession,
                      })
                  );

                  return res;
                } catch (error) {
                  log.error({ error, name, args }, "Error processing mutation");
                  captureException(error, {
                    extra: {
                      name,
                      args,
                      zeroSession,
                    },
                    tags: {
                      "zero.mutate.name": name,
                      "zero.mutate.args": JSON.stringify(args),
                    },
                  });
                  throw error;
                }
              }),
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
        // @ts-expect-error - session.activeOrganizationId does exist
        memberId: session.activeMemberId,
        // @ts-expect-error - session.activeOrganizationId does exist
        orgId: session.activeOrganizationId,
        userId: user.id,
      };

      const result = await startSpan(
        { name: "zero-handle-queries", op: "zero.queries" },
        async () =>
          await handleQueryRequest(
            (name, args) => {
              const query = startSpan({ name: `QUERY ${name}`, op: "zero.query.getQuery" }, () =>
                mustGetQuery(queries, name)
              );
              return startSpan({ name: `QUERY ${name}`, op: "zero.query.render" }, () =>
                query.fn({ args, ctx: zeroSession })
              );
            },
            schema,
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
  );
