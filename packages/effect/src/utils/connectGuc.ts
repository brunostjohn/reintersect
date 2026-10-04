import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const CONNECT_APPLY_GUC = "reintersect.connect_apply";

export const CONNECT_CAPTURE_GUC = "reintersect.connect_capture";

export const SET_CONNECT_APPLY_SQL = `SELECT set_config('${CONNECT_APPLY_GUC}', 'on', true)`;

export const SET_CONNECT_CAPTURE_OFF_SQL = `SELECT set_config('${CONNECT_CAPTURE_GUC}', 'off', true)`;

export const markConnectApply = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.$executeRawUnsafe(SET_CONNECT_APPLY_SQL);
});

export const markConnectCaptureOff = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.$executeRawUnsafe(SET_CONNECT_CAPTURE_OFF_SQL);
});
