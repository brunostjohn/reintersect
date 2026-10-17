import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Schema } from "effect";

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

export const rowCtid = Effect.fn("test.rowCtid")(function* (table: string, id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});
