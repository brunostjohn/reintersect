import { HttpApiMiddleware } from "@effect/platform";
import { RpcMiddleware } from "@effect/rpc";
import { GenericError } from "@reintersect/effect/errors";
import { Schema } from "effect";
import { UnauthorizedError } from "#errors/index";
import { CurrentApiKey } from "#middleware/apiKey/shared";

const middlewareErrors = Schema.Union(GenericError, UnauthorizedError);

export class ReadOnlyApiKeyMiddleware extends HttpApiMiddleware.Tag<ReadOnlyApiKeyMiddleware>()(
  "@reintersect/middleware/apiKey/readOnly",
  {
    failure: middlewareErrors,
    provides: CurrentApiKey,
  },
) {}

export class ReadOnlyApiKeyRpcMiddleware extends RpcMiddleware.Tag<ReadOnlyApiKeyRpcMiddleware>()(
  "@reintersect/middleware/apiKey/readOnly/Rpc",
  {
    failure: middlewareErrors,
    provides: CurrentApiKey,
  },
) {}
