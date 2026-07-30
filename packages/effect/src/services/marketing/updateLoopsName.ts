import type { PrismaService } from "@reintersect/database";
import type { Loops } from "#services/loops";
import type { UpdateLoopsNameOptions } from "#services/marketing/types";
import type { S3Service } from "#services/s3/index";
import { Effect } from "effect";
import { buildProperties } from "#services/marketing/properties";
import { resolveUser } from "#services/marketing/resolveUser";

export const updateLoopsUser = Effect.fn("MarketingService.updateLoopsName")(function* (
  opts: UpdateLoopsNameOptions,
  db: PrismaService,
  { getFileIfKey }: S3Service,
  loops: Loops,
) {
  const user = yield* resolveUser(opts, db);
  const userImage = yield* getFileIfKey({ key: user.image });

  yield* loops.updateContact({
    userId: user.id,
    email: user.email,
    properties: {
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      ...buildProperties({ userImage }, { dropEmpty: true }),
    },
  });
});
