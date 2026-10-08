import type { Prisma } from "@reintersect/database";
import type { Option } from "effect";
import type { PageCursor } from "./cursor";
import type { EntryRow } from "./entries";

export interface WaitlistOrder {
  readonly where: Prisma.WaitlistWhereInput;
  readonly orderBy: Prisma.WaitlistOrderByWithRelationInput[];
  readonly keyOf: (row: EntryRow) => PageCursor;
  readonly after: (cursor: PageCursor) => Option.Option<Prisma.WaitlistWhereInput>;
}
