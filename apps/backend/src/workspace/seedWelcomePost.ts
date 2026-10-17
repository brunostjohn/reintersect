import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { Effect, Option } from "effect";
import { circleChatEnabled } from "#circleChat/flag";
import { seedWelcomeChatMessage } from "#workspace/welcomeChatMessage";
import { seedWelcomeConversation } from "#workspace/welcomeConversation";

interface SeedWelcomePostOptions {
  readonly organizationId: string;
  readonly workspaceName: string;
  readonly ownerUserId: string;
}

export const seedWelcomePost = Effect.fn("workspace.seedWelcomePost")(
  function* ({ organizationId, workspaceName, ownerUserId }: SeedWelcomePostOptions) {
    const db = yield* PrismaService;

    const general = yield* db.team
      .findFirst({
        where: { orgId: organizationId, slug: "general" },
        select: { id: true, kind: true, ...teamHeadSelect },
      })
      .pipe(Effect.andThen(Option.fromNullable));
    const seeded = yield* db.teamMessageBoardPost.findFirst({
      where: { teamId: general.id, seeded: true },
      select: { id: true },
    });

    if (seeded !== null) return;

    const chatOn = yield* circleChatEnabled({ orgId: organizationId, userId: ownerUserId });
    const head = teamHead(general);

    yield* Effect.if(general.kind === "chat" && chatOn, {
      onTrue: () =>
        seedWelcomeChatMessage({
          general: { id: general.id, latestStreamEntryId: head.latestStreamEntryId },
          workspaceName,
        }),
      onFalse: () =>
        seedWelcomeConversation({
          organizationId,
          ownerUserId,
          general: { id: general.id, latestActivityId: head.latestActivityId },
          workspaceName,
        }),
    });
  },
  (effect, { organizationId }) =>
    effect.pipe(
      Effect.catchTag("NoSuchElementException", () =>
        Effect.logWarning("Skipped the welcome post because the General circle was not ready", {
          organizationId,
        }),
      ),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to seed the welcome post", { cause, organizationId }),
      ),
    ),
);
