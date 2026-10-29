import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectViewAuthor } from "@reintersect/effect/schema";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { actorIdentity } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { publicAvatarUrl } from "./viewContext";

export interface StoryAuthorContext {
  readonly apollo: Option.Option<string>;
  readonly workspaceName: string;
}

export const storyAuthor = (
  actor: ActorIdentityRow,
  { apollo, workspaceName }: StoryAuthorContext,
) => {
  const identity = actorIdentity(actor);

  return {
    id: identity.id,
    name: identity.name,
    avatarUrl: publicAvatarUrl(apollo)(identity),
    kind: identity.kind,
    ...Option.match(identity.external, {
      onNone: () => ({
        workspaceName: identity.kind === "member" ? workspaceName : null,
        peerKind: null,
      }),
      onSome: (external) => ({
        workspaceName: external.workspaceName,
        peerKind: external.peerKind,
      }),
    }),
  } satisfies ConnectViewAuthor;
};

export interface LoadStoryPeopleOptions {
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly context: StoryAuthorContext;
}

export const loadStoryPeople = Effect.fn("publicLinks.snapshot.storyPeople")(function* ({
  organizationId,
  memberIds,
  context,
}: LoadStoryPeopleOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return [];

  const members = yield* db.member
    .findMany({
      where: { id: { in: Array.dedupe(memberIds) }, organizationId, deactivated: false },
      select: { id: true, actor: { select: ACTOR_IDENTITY_SELECT } },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the people in a story" })));
  const actors = HashMap.fromIterable(
    Array.filterMap(members, ({ id, actor }) =>
      Option.map(Option.fromNullable(actor), (row) => [id, row] as const),
    ),
  );

  return Array.filterMap(memberIds, (memberId) =>
    Option.map(HashMap.get(actors, memberId), (actor) => storyAuthor(actor, context)),
  );
});

export interface ActiveStoryPeopleOptions {
  readonly organizationId: string;
  readonly actorIds: ReadonlyArray<string>;
}

export const loadActiveStoryPeople = Effect.fn("publicLinks.storyPeople.active")(function* ({
  organizationId,
  actorIds,
}: ActiveStoryPeopleOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(actorIds)) return Array.empty<string>();

  const active = yield* db.actor
    .findMany({
      where: {
        id: { in: Array.dedupe(actorIds) },
        member: { organizationId, deactivated: false },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to check the people in a story" })));

  return Array.map(active, ({ id }) => id);
});
