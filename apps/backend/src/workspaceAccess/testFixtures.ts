import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const seedUser = Effect.fn("test.workspaceAccess.seedUser")(function* (email: string) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.user.create({ data: { id, name: "Ana Ruiz", email, emailVerified: true } });

  return id;
});

export const seedWorkspace = Effect.fn("test.workspaceAccess.seedWorkspace")(function* (
  ownerUserId: string,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.organization.create({
    data: { id, name: "Acme", members: { create: { userId: ownerUserId, role: "owner" } } },
  });

  return id;
});
