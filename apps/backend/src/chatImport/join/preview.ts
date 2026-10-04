import { Array, Effect, Option } from "effect";
import { CurrentSessionAndUser } from "#middleware/auth/definition";
import { findActiveMembership } from "#workspaceDomains/ensureMember";
import { loadDiscordJoin } from "./lookup";
import {
  discordAuthoredMessages,
  discordPersonCircles,
  resolveDiscordJoinPerson,
  resolveMemberDiscordPerson,
} from "./person";

interface PreviewPerson {
  readonly id: string;
  readonly sourceUserId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

interface PersonPreviewOptions {
  readonly importId: string;
  readonly person: PreviewPerson;
}

const personPreview = Effect.fn("chatImport.join.personPreview")(function* ({
  importId,
  person,
}: PersonPreviewOptions) {
  const { circles, messageCount } = yield* Effect.all({
    circles: discordPersonCircles({ importId, sourceUserId: person.sourceUserId }),
    messageCount: discordAuthoredMessages({ importId, personId: person.id }),
  });

  return {
    person: { displayName: person.displayName, avatarUrl: Option.fromNullable(person.avatarUrl) },
    messageCount,
    circles: Array.map(circles, ({ name, emoji }) => ({ name, emoji })),
  };
});

export const getDiscordJoinPreview = Effect.fn("chatImport.join.preview")(function* (
  token: string,
) {
  const { user } = yield* CurrentSessionAndUser;

  const join = yield* loadDiscordJoin(token);
  const workspace = { organizationId: join.organizationId, slug: join.organization.slug };
  const membership = yield* findActiveMembership({
    organizationId: join.organizationId,
    userId: user.id,
  });

  if (Option.isSome(membership)) {
    return yield* Effect.gen(function* () {
      const person = yield* resolveMemberDiscordPerson({ join, userId: user.id });

      if (Option.isNone(person)) return { _tag: "alreadyMember" as const, ...workspace };

      const preview = yield* personPreview({ importId: join.id, person: person.value });

      return { _tag: "memberMatch" as const, ...preview, ...workspace };
    }).pipe(
      Effect.catchTag("DiscordJoinNoDiscordAccountError", () =>
        Effect.succeed({ _tag: "memberNoDiscord" as const, ...workspace }),
      ),
    );
  }

  return yield* resolveDiscordJoinPerson({ join, userId: user.id }).pipe(
    Effect.flatMap((person) => personPreview({ importId: join.id, person })),
    Effect.map((preview) => ({ _tag: "match" as const, ...preview })),
    Effect.catchTags({
      DiscordJoinLinkOffError: () => Effect.succeed({ _tag: "linkOff" as const }),
      DiscordJoinNoDiscordAccountError: () => Effect.succeed({ _tag: "noDiscordAccount" as const }),
      DiscordJoinNotOnListError: ({ adminName }) =>
        Effect.succeed({ _tag: "notOnList" as const, adminName }),
    }),
  );
});
