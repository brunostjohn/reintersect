import type {
  EnsureLiveKitRoomOptions,
  LiveKitParticipantTarget,
  MintLiveKitTokenOptions,
  SendLiveKitDataOptions,
  UpdateLiveKitParticipantOptions,
} from "./types";
import { HttpServerRequest } from "@effect/platform";
import { Config, Effect, Redacted, Schema } from "effect";
import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  WebhookReceiver,
} from "livekit-server-sdk";
import { CALL_ROOM_MAX_PARTICIPANTS } from "#calls/constants";
import { CallsConfigurationError, WebhookPayloadError, WebhookSignatureError } from "#errors/index";
import {
  LIVEKIT_ALREADY_EXISTS_CODE,
  LIVEKIT_NOT_FOUND_CODE,
  type LiveKitError,
  type LiveKitOperation,
  toLiveKitError,
} from "./errors";
import { LiveKitWebhookEventSchema } from "./types";
import { toLiveKitParticipant, toLiveKitRoom, toProtoJson } from "./wire";

const ROOM_EMPTY_TIMEOUT_SECONDS = 600;
const ROOM_DEPARTURE_TIMEOUT_SECONDS = 300;
const ROOM_MAX_PARTICIPANTS = CALL_ROOM_MAX_PARTICIPANTS + 1;

const tryLiveKit = <A>(operation: LiveKitOperation, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: toLiveKitError(operation) });

const hasCode = (code: string) => (error: LiveKitError) => error.code === code;

const signatureError = (reason: string) =>
  new WebhookSignatureError({ provider: "livekit", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "livekit", reason });

export class LiveKit extends Effect.Service<LiveKit>()("@reintersect/effect/services/LiveKit", {
  effect: Effect.gen(function* () {
    const config = yield* Config.all({
      url: Config.string("LIVEKIT_URL"),
      apiKey: Config.string("LIVEKIT_API_KEY"),
      apiSecret: Config.redacted("LIVEKIT_API_SECRET"),
    }).pipe(
      Effect.mapError(
        () =>
          new CallsConfigurationError({
            service: "livekit",
            message: "The LiveKit configuration is unavailable",
          }),
      ),
    );
    const apiHost = config.url.replace(/^wss:\/\//, "https://").replace(/^ws:\/\//, "http://");
    const apiSecret = Redacted.value(config.apiSecret);
    const rooms = new RoomServiceClient(apiHost, config.apiKey, apiSecret);
    const receiver = new WebhookReceiver(config.apiKey, apiSecret);

    const listRooms = Effect.fn("livekit.listRooms")(function* (names?: ReadonlyArray<string>) {
      yield* Effect.annotateCurrentSpan("livekit.room_count", names?.length ?? 0);

      const found = yield* tryLiveKit("listRooms", () =>
        rooms.listRooms(names === undefined ? undefined : [...names]),
      );

      return found.map(toLiveKitRoom);
    });

    const ensureRoom = Effect.fn("livekit.ensureRoom")(function* (
      options: EnsureLiveKitRoomOptions,
    ) {
      yield* Effect.annotateCurrentSpan("livekit.room", options.name);

      const sid = yield* tryLiveKit("ensureRoom", () =>
        rooms.createRoom({
          name: options.name,
          emptyTimeout: ROOM_EMPTY_TIMEOUT_SECONDS,
          departureTimeout: ROOM_DEPARTURE_TIMEOUT_SECONDS,
          maxParticipants: ROOM_MAX_PARTICIPANTS,
          metadata: options.metadata,
        }),
      ).pipe(
        Effect.map((room) => room.sid),
        Effect.catchIf(hasCode(LIVEKIT_ALREADY_EXISTS_CODE), () =>
          tryLiveKit("ensureRoom", () => rooms.listRooms([options.name])).pipe(
            Effect.map((found) => found[0]?.sid ?? ""),
          ),
        ),
      );

      return { sid: sid || null };
    });

    const mintToken = Effect.fn("livekit.mintToken")(function* (options: MintLiveKitTokenOptions) {
      yield* Effect.annotateCurrentSpan({
        "livekit.room": options.room,
        "livekit.identity": options.identity,
      });

      const token = new AccessToken(config.apiKey, apiSecret, {
        identity: options.identity,
        name: options.name,
        ttl: options.ttlSeconds,
        attributes: options.attributes === undefined ? undefined : { ...options.attributes },
        metadata: options.metadata,
      });
      token.kind = options.kind ?? "standard";
      token.addGrant({
        roomJoin: true,
        room: options.room,
        canPublish: options.canPublish,
        canSubscribe: true,
        canPublishData: options.canPublishData ?? false,
        canUpdateOwnMetadata: options.canUpdateOwnMetadata ?? false,
      });

      return yield* tryLiveKit("mintToken", () => token.toJwt());
    });

    const listParticipants = Effect.fn("livekit.listParticipants")(function* (room: string) {
      yield* Effect.annotateCurrentSpan("livekit.room", room);

      const participants = yield* tryLiveKit("listParticipants", () =>
        rooms.listParticipants(room),
      );

      return participants.map(toLiveKitParticipant);
    });

    const removeParticipant = Effect.fn("livekit.removeParticipant")(function* (
      target: LiveKitParticipantTarget,
    ) {
      yield* Effect.annotateCurrentSpan({
        "livekit.room": target.room,
        "livekit.identity": target.identity,
      });

      yield* tryLiveKit("removeParticipant", () =>
        rooms.removeParticipant(target.room, target.identity),
      ).pipe(Effect.catchIf(hasCode(LIVEKIT_NOT_FOUND_CODE), () => Effect.void));
    });

    const deleteRoom = Effect.fn("livekit.deleteRoom")(function* (room: string) {
      yield* Effect.annotateCurrentSpan("livekit.room", room);

      yield* tryLiveKit("deleteRoom", () => rooms.deleteRoom(room)).pipe(
        Effect.catchIf(hasCode(LIVEKIT_NOT_FOUND_CODE), () => Effect.void),
      );
    });

    const updateParticipant = Effect.fn("livekit.updateParticipant")(function* (
      options: UpdateLiveKitParticipantOptions,
    ) {
      yield* Effect.annotateCurrentSpan({
        "livekit.room": options.room,
        "livekit.identity": options.identity,
      });

      const participant = yield* tryLiveKit("updateParticipant", () =>
        rooms.updateParticipant(options.room, options.identity, {
          attributes: options.attributes === undefined ? undefined : { ...options.attributes },
          metadata: options.metadata,
          permission: options.permission,
        }),
      );

      return toLiveKitParticipant(participant);
    });

    const sendData = Effect.fn("livekit.sendData")(function* (options: SendLiveKitDataOptions) {
      yield* Effect.annotateCurrentSpan({
        "livekit.room": options.room,
        "livekit.topic": options.topic,
      });

      yield* tryLiveKit("sendData", () =>
        rooms.sendData(
          options.room,
          new TextEncoder().encode(JSON.stringify(options.payload)),
          DataPacket_Kind.RELIABLE,
          {
            topic: options.topic,
            destinationIdentities:
              options.destinationIdentities === undefined
                ? undefined
                : [...options.destinationIdentities],
          },
        ),
      );
    });

    const verifyWebhook = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;

      const { authorization } = request.headers;
      if (!authorization) return yield* signatureError("MissingAuthorizationHeader");

      const body = yield* request.text.pipe(Effect.mapError(() => payloadError("UnreadableBody")));

      const event = yield* Effect.tryPromise({
        try: () => receiver.receive(body, authorization),
        catch: (error) =>
          error instanceof SyntaxError
            ? payloadError("InvalidJson")
            : signatureError("SignatureVerificationFailed"),
      });

      return yield* Schema.decodeUnknown(LiveKitWebhookEventSchema)(toProtoJson(event)).pipe(
        Effect.mapError(() => payloadError("PayloadDidNotMatchSchema")),
      );
    }).pipe(Effect.withSpan("livekit.verifyWebhook"));

    return {
      ensureRoom,
      mintToken,
      listRooms,
      listParticipants,
      removeParticipant,
      deleteRoom,
      updateParticipant,
      sendData,
      verifyWebhook,
    };
  }),
  accessors: true,
}) {}
