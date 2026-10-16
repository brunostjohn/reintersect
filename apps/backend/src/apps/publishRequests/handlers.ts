import { Effect } from "effect";
import { requireConsentContext } from "#apps/install/access";
import { logRpcFailure } from "#utils/rpcFailures";
import { approveAppPublishRequest, declineAppPublishRequest } from "./decide";
import { AppPublishRequestsRPC } from "./rpc";
import { loadPublishRequest, publishRequestView } from "./view";

const logFailure = logRpcFailure({ scope: "appPublishRequests", infrastructureTags: ["DbError"] });

export const AppPublishRequestsRPCLive = AppPublishRequestsRPC.toLayer({
  GetAppPublishRequest: ({ requestId }) =>
    Effect.gen(function* () {
      const consent = yield* requireConsentContext;

      const request = yield* loadPublishRequest({ requestId, consent });

      return yield* publishRequestView(request, consent);
    }).pipe(logFailure("get")),
  ApproveAppPublishRequest: (payload) =>
    approveAppPublishRequest(payload).pipe(logFailure("approve")),
  DeclineAppPublishRequest: ({ requestId }) =>
    declineAppPublishRequest(requestId).pipe(logFailure("decline")),
});
