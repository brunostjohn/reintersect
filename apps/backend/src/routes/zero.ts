import { Elysia } from "elysia";
import { PushProcessor, ZQLDatabase, PostgresJSConnection } from "@rocicorp/zero/pg";
import { handleGetQueriesRequest } from "@rocicorp/zero/server";
import { queries, schema } from "@/zeroSchema";
import { createServerMutators } from "@/zero/mutations/server";
import postgres from "postgres";
import { withValidation, ReadonlyJSONValue } from "@rocicorp/zero";
import { decode } from "jsonwebtoken";
import { Resource } from "sst";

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
      const jwt = request.headers.get("Authorization")?.split(" ")[1];
      if (!jwt) {
        console.log("No JWT in push request");
        return new Response("Unauthorized", { status: 401 });
      }

      const session = decode(jwt) as { memberId: string; orgId: string; userId: string };

      console.log("Session", session);

      const result = await processor.process(createServerMutators(session), request);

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
      const jwt = request.headers.get("Authorization")?.split(" ")[1];
      if (!jwt) {
        console.log("No JWT in queries request");
        return new Response("Unauthorized", { status: 401 });
      }

      const session = decode(jwt) as { memberId: string; orgId: string; userId: string };
      console.log("Session", session);

      const res = await handleGetQueriesRequest(
        (name, args) => getQuery(session, name, args),
        schema,
        request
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
