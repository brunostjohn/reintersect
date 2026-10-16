import { Duration, Schema } from "effect";

export const APP_DEV_RELAY_PATH = "/v0/apps/dev/relay";

export const APP_DEV_RELAY_DELIVERY_METHOD = "POST";

export const APP_DEV_RELAY_DELIVERY_PATH = "/";

export const APP_DEV_RELAY_HEARTBEAT_INTERVAL = Duration.seconds(15);

export const APP_DEV_RELAY_IDLE_TIMEOUT = Duration.seconds(45);

export const APP_DEV_RELAY_HELLO_TIMEOUT = Duration.seconds(10);

export const APP_DEV_RELAY_MAX_FRAME_BYTES = 4_194_304;

export const APP_DEV_RELAY_MAX_BODY_BYTES = 1_048_576;

export const AppDevRelayCloseKeySchema = Schema.Literal(
  "protocolError",
  "helloTimeout",
  "installNotFound",
  "manifestOutdated",
  "frameTooLarge",
  "heartbeatTimeout",
  "superseded",
  "unavailable",
);
export type AppDevRelayCloseKey = typeof AppDevRelayCloseKeySchema.Type;

export const APP_DEV_RELAY_CLOSE_CODES = {
  protocolError: 4000,
  helloTimeout: 4001,
  installNotFound: 4002,
  manifestOutdated: 4003,
  frameTooLarge: 4004,
  heartbeatTimeout: 4005,
  superseded: 4006,
  unavailable: 4007,
} as const satisfies Record<AppDevRelayCloseKey, number>;

const RelayIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

const HttpHeadersSchema = Schema.Record({ key: Schema.String, value: Schema.String });

export const AppDevRelayHelloFrameSchema = Schema.Struct({
  kind: Schema.Literal("hello"),
  devInstallId: RelayIdSchema,
  appVersionHash: RelayIdSchema,
});

export const AppDevRelayResponseFrameSchema = Schema.Struct({
  kind: Schema.Literal("response"),
  deliveryId: RelayIdSchema,
  status: Schema.Int.pipe(Schema.between(100, 599)),
  headers: HttpHeadersSchema,
  body: Schema.String,
});
export type AppDevRelayResponseFrame = typeof AppDevRelayResponseFrameSchema.Type;

export const AppDevRelayPingFrameSchema = Schema.Struct({ kind: Schema.Literal("ping") });

export const AppDevRelayPongFrameSchema = Schema.Struct({ kind: Schema.Literal("pong") });

export const AppDevRelayReadyFrameSchema = Schema.Struct({ kind: Schema.Literal("ready") });

export const AppDevRelayDeliveryFrameSchema = Schema.Struct({
  kind: Schema.Literal("delivery"),
  deliveryId: RelayIdSchema,
  request: Schema.Struct({
    method: Schema.Literal(APP_DEV_RELAY_DELIVERY_METHOD),
    path: Schema.String,
    headers: HttpHeadersSchema,
    body: Schema.String,
  }),
});
export type AppDevRelayDeliveryFrame = typeof AppDevRelayDeliveryFrameSchema.Type;

export const AppDevRelayClientFrameSchema = Schema.Union(
  AppDevRelayHelloFrameSchema,
  AppDevRelayResponseFrameSchema,
  AppDevRelayPingFrameSchema,
  AppDevRelayPongFrameSchema,
);
export type AppDevRelayClientFrame = typeof AppDevRelayClientFrameSchema.Type;

export const AppDevRelayServerFrameSchema = Schema.Union(
  AppDevRelayReadyFrameSchema,
  AppDevRelayDeliveryFrameSchema,
  AppDevRelayPingFrameSchema,
  AppDevRelayPongFrameSchema,
);
export type AppDevRelayServerFrame = typeof AppDevRelayServerFrameSchema.Type;

export const AppDevRelayClientFrameJsonSchema = Schema.parseJson(AppDevRelayClientFrameSchema);

export const AppDevRelayServerFrameJsonSchema = Schema.parseJson(AppDevRelayServerFrameSchema);
