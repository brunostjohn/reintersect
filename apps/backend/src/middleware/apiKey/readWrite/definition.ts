import { HttpApiMiddleware } from "@effect/platform";
import { RpcMiddleware } from "@effect/rpc";
import { GenericError } from "@reintersect/effect/errors";
import { Schema } from "effect";
import { UnauthorizedError } from "#errors/index";
import { CurrentApiKey } from "#middleware/apiKey/shared";

const middlewareErrors = Schema.Union(GenericError, UnauthorizedError);

export class ReadWriteApiKeyMiddleware extends HttpApiMiddleware.Tag<ReadWriteApiKeyMiddleware>()(
  "@reintersect/middleware/apiKey/readWrite",
  {
    failure: middlewareErrors,
    provides: CurrentApiKey,
  },
) {}

export class ReadWriteApiKeyRpcMiddleware extends RpcMiddleware.Tag<ReadWriteApiKeyRpcMiddleware>()(
  "@reintersect/middleware/apiKey/readWrite/Rpc",
  {
    failure: middlewareErrors,
    provides: CurrentApiKey,
  },
) {}
