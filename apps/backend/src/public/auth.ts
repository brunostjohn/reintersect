import type { ReintersectApiRequiredAccess } from "#public/types";
import {
  ReintersectApiReadMiddleware,
  ReintersectApiWriteMiddleware,
} from "@reintersect/api/server";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { authenticateApiKey } from "#public/auth/principal";
import { BetterAuth } from "#services/index";

const makeReintersectApiMiddleware = Effect.fn("reintersectApi.auth.makeMiddleware")(function* (
  requiredAccess: ReintersectApiRequiredAccess,
) {
  const auth = yield* BetterAuth;
  const db = yield* PrismaService;

  return {
    bearer: Effect.fn(`reintersectApi.auth.bearer.${requiredAccess}`)((token) =>
      authenticateApiKey({ auth, db, requiredAccess, token }),
    ),
  };
});

export const ReintersectApiReadMiddlewareLive = Layer.effect(
  ReintersectApiReadMiddleware,
  makeReintersectApiMiddleware("read"),
);

export const ReintersectApiWriteMiddlewareLive = Layer.effect(
  ReintersectApiWriteMiddleware,
  makeReintersectApiMiddleware("readWrite"),
);
