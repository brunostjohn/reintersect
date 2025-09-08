import { Elysia } from "elysia";
import { PushProcessor, ZQLDatabase, PostgresJSConnection } from "@rocicorp/zero/pg";
import { handleGetQueriesRequest } from "@rocicorp/zero/server";
import { env } from "@/env";
import { createServerMutators, schema } from "@/zeroSchema";
import postgres from "postgres";
import { withValidation, ReadonlyJSONValue } from "@rocicorp/zero";

const processor = new PushProcessor(
  new ZQLDatabase(new PostgresJSConnection(postgres(env.DATABASE_URL)), schema)
);

// Build a map of queries with validation by name.
const validated = Object.fromEntries([].map((q) => [q.queryName, withValidation(q)]));

function getQuery(name: string, args: readonly ReadonlyJSONValue[]) {
  const q = validated[name];
  if (!q) {
    throw new Error(`No such query: ${name}`);
  }
  return {
    // First param is the context for contextful queries.
    // `args` are validated using the `parser` you provided with
    // the query definition.
    query: q(undefined, ...args),
  };
}

export const zeroHandle = new Elysia()
  .post(
    "/push",
    async ({ request }) => {
      const result = await processor.process(createServerMutators(), request);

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
      const res = await handleGetQueriesRequest(getQuery, schema, request);
      return res;
    },
    {
      detail: {
        tags: ["Zero"],
      },
      parse: () => 1,
    }
  );
