import { seedConversationSurfaces } from "@/seed/circleChat";
import { db, redis } from "@/seed/db";
import "@/seed/init";
import { seedLocalModelAuth } from "@/seed/modelAuth";
import { seedRealisticWorkspace } from "@/seed/realistic";
import { seed } from "@/seed/seed";
import { seedWorkspaceAccess } from "@/seed/workspaceAccess";

export async function main() {
  await redis.flushall();

  await seed(db);
  await seedWorkspaceAccess(db);
  await seedLocalModelAuth(db);

  const teams = await db.team.findMany({ select: { id: true } });
  await seedConversationSurfaces(
    db,
    teams.map(({ id }) => id),
  );
  await seedRealisticWorkspace(db);
}
