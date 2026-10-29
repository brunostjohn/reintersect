import {
  type ConnectionTransactionOrigin,
  isTransactionOrigin,
  type LocalTransactionOrigin,
} from "@hocuspocus/server";
import { Option, pipe, Schema } from "effect";

const EditorContextSchema = Schema.Struct({ memberId: Schema.NonEmptyString });

export const LENS_ORIGIN = {
  source: "local",
  context: { collab: "lens" },
} as const satisfies LocalTransactionOrigin;

export const LOAD_ORIGIN = {
  source: "local",
  context: { collab: "load" },
} as const satisfies LocalTransactionOrigin;

export const MIRROR_ORIGIN = {
  source: "local",
  context: { collab: "mirror" },
} as const satisfies LocalTransactionOrigin;

export const isLensOrigin = (origin: unknown) => origin === LENS_ORIGIN;

export const isClientOrigin = (origin: unknown) =>
  isTransactionOrigin(origin) && (origin.source === "connection" || origin.source === "redis");

const isConnectionOrigin = (origin: unknown): origin is ConnectionTransactionOrigin =>
  isTransactionOrigin(origin) && origin.source === "connection";

export const connectionMemberOf = (origin: unknown) =>
  pipe(
    Option.liftPredicate(origin, isConnectionOrigin),
    Option.flatMap(({ connection }) =>
      Schema.decodeUnknownOption(EditorContextSchema)(connection.context),
    ),
    Option.map(({ memberId }) => memberId),
  );
