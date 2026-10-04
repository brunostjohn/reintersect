import type { ActorIdentityRow } from "@reintersect/database";
import type { Prisma, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import {
  ACTOR_IDENTITY_SELECT,
  PrismaService,
  PrismaTransactionClientService,
} from "@reintersect/database";
import {
  actorIdentity,
  backendUrl,
  connectAvatarUrl,
  deriveAvatarKey,
} from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";

export const ORIGIN_ACTOR_SELECT = {
  ...ACTOR_IDENTITY_SELECT,
  externalWorkspaceName: true,
} as const;

export type OriginActor = ActorIdentityRow & { readonly externalWorkspaceName: string | null };

interface ExternalProfile {
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
  readonly externalWorkspaceName: string | null;
}

interface ProfileOptions {
  readonly originActor: OriginActor;
  readonly originOrgName: string;
  readonly linkNonce: string;
}

const externalProfile = ({ originActor, originOrgName, linkNonce }: ProfileOptions) =>
  Match.value(originActor).pipe(
    Match.withReturnType<ExternalProfile>(),
    Match.when({ kind: "external" }, (actor) => ({
      displayName: actor.displayName,
      avatarUrl: actor.avatarUrl,
      externalWorkspaceName: actor.externalWorkspaceName,
    })),
    Match.when({ kind: Match.is("member", "app", "imported", "agent") }, (actor) => {
      const identity = actorIdentity(actor);

      return {
        displayName: identity.name,
        avatarUrl: Option.match(identity.avatar, {
          onNone: () => null,
          onSome: () =>
            connectAvatarUrl({
              backendUrl,
              actorId: actor.id,
              key: deriveAvatarKey({ nonce: linkNonce, actorId: actor.id }),
            }),
        }),
        externalWorkspaceName: originOrgName,
      };
    }),
    Match.exhaustive,
  );

export interface ResolveExternalActorOptions extends ProfileOptions {
  readonly tx: Prisma.TransactionClient;
  readonly sourcePeer: TeamConnectionPeer;
}

export const resolveExternalActor = Effect.fn("connect.resolveExternalActor")(
  function* ({ sourcePeer, ...profileOptions }: ResolveExternalActorOptions) {
    const db = yield* PrismaService;

    const profile = externalProfile(profileOptions);
    const externalUserId = profileOptions.originActor.id;

    return yield* db.actor.upsert({
      where: { sourcePeerId_externalUserId: { sourcePeerId: sourcePeer.id, externalUserId } },
      create: { kind: "external", sourcePeerId: sourcePeer.id, externalUserId, ...profile },
      update: profile,
      select: { id: true },
    });
  },
  (effect, { tx }) => Effect.provideService(effect, PrismaTransactionClientService, tx),
);
