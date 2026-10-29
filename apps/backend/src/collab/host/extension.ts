import type {
  connectedPayload,
  Document,
  onAuthenticatePayload,
  onLoadDocumentPayload,
} from "@hocuspocus/server";
import type { StoryTicketClaims } from "#collab/auth/ticket";
import type {
  CollabActor,
  CollabAuthenticated,
  CollabHostContext,
  CollabStoryHooks,
} from "#collab/host/hocuspocus";
import type { StoryRoom } from "#collab/room";
import { PrismaService } from "@reintersect/database";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { Array, Clock, Effect, Option, Record, Runtime, Schedule, Schema } from "effect";
import * as Y from "yjs";
import { StoryAccess } from "#collab/auth/access";
import { locateStoryConnections } from "#collab/auth/affected";
import { storyComposing } from "#collab/auth/composing";
import { verifyStoryCollabTicket } from "#collab/auth/ticket";
import {
  configuredTicketSecret,
  STORY_COLLAB_PRESENCE_HEARTBEAT_INTERVAL,
  STORY_COLLAB_TICKET_SECRET_MISSING,
} from "#collab/config";
import { loadCollabPresence } from "#collab/host/collabPresence";
import { CollabConnections } from "#collab/host/connections";
import { CollabHost, staleRoom } from "#collab/host/hocuspocus";
import { StoryIngress } from "#collab/host/ingress";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryLease } from "#collab/ownership/lease";
import { LoadViewRpc } from "#collab/ownership/ownerRpc";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryRoomSchema } from "#collab/room";
import { StoryFragmentInvalid, StoryOwnerUnavailableError } from "#collab/types";

const HEARTBEAT_CONCURRENCY = 4;

interface TicketMatchOptions {
  readonly claims: StoryTicketClaims;
  readonly room: StoryRoom;
  readonly documentName: string;
  readonly actor: CollabActor;
  readonly fingerprint: string;
}

const ticketMatches = ({ claims, room, documentName, actor, fingerprint }: TicketMatchOptions) =>
  claims.room === documentName &&
  claims.storyId === room.storyId &&
  claims.memberId === actor.memberId &&
  claims.organizationId === actor.organizationId &&
  claims.userId === actor.userId &&
  claims.schemaFingerprint === fingerprint;

interface PlaceRoomOptions {
  readonly storyId: string;
  readonly documentName: string;
  readonly document: Document;
}

interface ReplicateOptions extends PlaceRoomOptions {
  readonly owner: string;
}

export class CollabStoryExtension extends Effect.Service<CollabStoryExtension>()(
  "@reintersect/backend/collab/CollabStoryExtension",
  {
    scoped: Effect.gen(function* () {
      const host = yield* CollabHost;
      const access = yield* StoryAccess;
      const registry = yield* StoryOwnerRegistry;
      const rpc = yield* ReplicaRpc;
      const lease = yield* StoryLease;
      const presence = yield* StoryPresence;
      const connections = yield* CollabConnections;
      const ingress = yield* StoryIngress;
      const db = yield* PrismaService;
      const { fingerprint } = yield* StoryCollabSchema;
      const { replicaKey } = yield* ReplicaIdentity;
      const runtime = yield* Effect.runtime<never>();

      const refuse = <A, E extends { readonly _tag: string }>(
        effect: Effect.Effect<A, E>,
        documentName: string,
      ) => {
        const refused = staleRoom(documentName);

        return effect.pipe(
          Effect.tapError((error) =>
            Effect.logInfo("Refused a story room", { storyId: refused.storyId, cause: error._tag }),
          ),
          Effect.mapError(() => refused),
        );
      };

      const authenticate = Effect.fn("collab.extension.authenticate")(
        function* ({
          documentName,
          token,
          context,
          connectionConfig,
        }: onAuthenticatePayload<CollabHostContext>) {
          const configured = yield* configuredTicketSecret;
          const now = yield* Clock.currentTimeMillis;

          if (Option.isNone(configured)) {
            yield* Effect.logWarning(STORY_COLLAB_TICKET_SECRET_MISSING);

            return yield* staleRoom(documentName);
          }

          const secret = configured.value;
          const { actor } = context;
          const room = yield* Schema.decodeUnknown(StoryRoomSchema)(documentName);
          const claims = yield* verifyStoryCollabTicket({ secret, token, now });

          yield* Effect.annotateCurrentSpan({ storyId: room.storyId, sigHash: room.sigHash });

          if (!ticketMatches({ claims, room, documentName, actor, fingerprint })) {
            return yield* staleRoom(documentName);
          }

          const session = {
            memberId: actor.memberId,
            orgId: actor.organizationId,
            userId: actor.userId,
          };

          yield* access.invalidateMember(actor.memberId);

          const signature = yield* access.signature({ session, storyId: room.storyId });
          const view = yield* db.storyView.findUnique({
            where: {
              storyId_signatureHash: { storyId: room.storyId, signatureHash: room.sigHash },
            },
            select: { epoch: true },
          });
          const current =
            signature.sigHash === room.sigHash &&
            Option.exists(Option.fromNullable(view), ({ epoch }) => epoch === room.epoch);

          if (!current) return yield* staleRoom(documentName);

          const composing = yield* storyComposing(room.storyId);

          yield* Effect.sync(() => {
            connectionConfig.readOnly = true;
          }).pipe(Effect.when(() => composing));

          const caretIdentity = yield* loadCollabPresence(actor.userId);

          return {
            storyId: room.storyId,
            memberId: actor.memberId,
            organizationId: actor.organizationId,
            sigHash: signature.sigHash,
            gates: signature.gates,
            room: documentName,
            presence: caretIdentity,
          } satisfies CollabAuthenticated;
        },
        (effect, { documentName }) =>
          refuse(effect.pipe(Effect.provideService(PrismaService, db)), documentName),
      );

      const replicate = Effect.fn("collab.extension.replicate")(function* ({
        storyId,
        owner,
        documentName,
        document,
      }: ReplicateOptions) {
        const { state } = yield* rpc.call({
          definition: LoadViewRpc,
          storyId,
          to: owner,
          payload: { storyId, command: { _tag: "LoadView", room: documentName } },
        });

        yield* Effect.try({
          try: () => Y.applyUpdate(document, state, LOAD_ORIGIN),
          catch: () => new StoryFragmentInvalid({ reason: "invalidStructure" }),
        });

        if (document.getXmlFragment(STORY_FRAGMENT).length === 0) {
          return yield* new StoryFragmentInvalid({ reason: "empty" });
        }
      });

      const placeRoom = Effect.fn("collab.extension.placeRoom")(function* (
        options: PlaceRoomOptions,
      ) {
        const { storyId, documentName, document } = options;
        const owned = yield* registry.owned(storyId);

        if (Option.isSome(owned)) {
          return yield* owned.value.attachRoom({ room: documentName, doc: document });
        }

        const holder = yield* lease.holder(storyId);

        if (Option.isNone(holder)) {
          return yield* new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });
        }
        if (holder.value === replicaKey) {
          const story = yield* registry.acquire(storyId);

          return yield* story.attachRoom({ room: documentName, doc: document });
        }

        yield* replicate({ ...options, owner: holder.value });
      });

      const load = Effect.fn("collab.extension.load")(
        function* ({ documentName, document }: onLoadDocumentPayload<CollabHostContext>) {
          const { storyId } = yield* Schema.decodeUnknown(StoryRoomSchema)(documentName);

          yield* Effect.annotateCurrentSpan({ storyId });

          const placement = { storyId, documentName, document };

          yield* placeRoom(placement).pipe(
            Effect.catchTag("StoryNotOwnerError", () => placeRoom(placement)),
          );
          yield* ingress.observe({ storyId, room: documentName, document });
        },
        (effect, { documentName }) => refuse(effect, documentName),
      );

      const connected = Effect.fn("collab.extension.connected")(function* ({
        connection,
        context,
      }: connectedPayload<CollabHostContext>) {
        const reader = Option.all({
          memberId: Option.fromNullable(context.memberId),
          gates: Option.fromNullable(context.gates),
        });

        if (Option.isNone(reader)) return;

        yield* connections.add({ connection, ...reader.value });
        yield* Effect.sync(() =>
          connection.onClose(() => Runtime.runSync(runtime)(connections.remove(connection))),
        );
        yield* connections
          .remove(connection)
          .pipe(Effect.when(() => !connection.document.hasConnection(connection)));
      });

      const heartbeat = Effect.gen(function* () {
        const located = locateStoryConnections(yield* connections.allEntries);
        const byStory = Array.groupBy(located, ({ storyId }) => storyId);

        yield* Effect.forEach(
          Record.toEntries(byStory),
          ([storyId, entries]) =>
            presence
              .heartbeat({
                storyId,
                replicaKey,
                rooms: Array.dedupe(
                  Array.map(entries, ({ entry }) => entry.connection.document.name),
                ),
              })
              .pipe(
                Effect.catchTag("RedisError", () =>
                  Effect.logWarning("Couldn't report this replica's story rooms", { storyId }),
                ),
              ),
          { concurrency: HEARTBEAT_CONCURRENCY, discard: true },
        );
      }).pipe(Effect.withSpan("collab.extension.heartbeat"));

      const hooks: CollabStoryHooks = {
        authenticate,
        load,
        connected,
        change: () => Effect.void,
        disconnect: () => Effect.void,
      };

      yield* host.install(hooks);
      yield* heartbeat.pipe(
        Effect.repeat(Schedule.spaced(STORY_COLLAB_PRESENCE_HEARTBEAT_INTERVAL)),
        Effect.forkScoped,
      );

      return hooks;
    }),
  },
) {}
