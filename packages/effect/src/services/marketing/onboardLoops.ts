import type { PrismaService } from "@reintersect/database";
import type { Loops } from "@/services/loops";
import type { OnboardUserOptions } from "@/services/marketing/types";
import type { S3Service } from "@/services/s3";
import { Effect } from "effect";
import { buildProperties } from "@/services/marketing/properties";
import { resolveUser } from "@/services/marketing/resolveUser";
import { resolveMailingLists } from "@/services/marketing/setMailingLists";

export const onboardUserLoops = Effect.fn("MarketingService.onboardUser.Loops")(function* (
  { source, mailingLists, ...rest }: OnboardUserOptions,
  loops: Loops,
  db: PrismaService,
  { getFile }: S3Service,
) {
  const userId = "user" in rest ? rest.user.id : rest.userId;

  const [user, [preExistingContact]] = yield* Effect.all(
    [
      resolveUser(rest, db),

      loops.findContact({
        userId,
      }),
    ],
    {
      concurrency: "unbounded",
    },
  );

  const shouldUpdateSource = !preExistingContact?.source;

  const userImage = user.image ? yield* getFile({ key: user.image }) : undefined;

  yield* loops.updateContact({
    userId,
    email: user.email,
    mailingLists: mailingLists ? resolveMailingLists(mailingLists) : undefined,
    properties: buildProperties(
      {
        userImage,
        firstName: user.firstName,
        lastName: user.lastName,
        source: shouldUpdateSource ? source : undefined,
      },
      { dropEmpty: true },
    ),
  });
});
