import { HttpApiBuilder } from "@effect/platform";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Effect } from "effect";
import { Api } from "#api";
import { withCallInfrastructureErrors } from "#routes/calls/errors";
import { clientAddress, consumeCallRateLimit } from "#routes/calls/rateLimits";
import {
  countWorkspacePublicLinks,
  listWorkspacePublicRecaps,
  stopWorkspacePublicRecap,
} from "./adminRecaps";
import { servePublicLinkFile } from "./files";
import { recordPublicLinkOpen } from "./opened";
import { readPublicLink } from "./read";
import { startPublicLinkConversion } from "./start";

export const PublicLinksApiLive = HttpApiBuilder.group(Api, "PublicLinks", (handlers) =>
  handlers
    .handle(
      "getPublicLink",
      Effect.fn("publicLinks.http.get")(function* ({ path: { token } }) {
        yield* consumeCallRateLimit({ rule: "publicLinkRead", subject: hashSecret(token) });

        return yield* readPublicLink(token);
      }),
    )
    .handle(
      "getPublicLinkFile",
      Effect.fn("publicLinks.http.file")(function* ({ path }) {
        const address = yield* clientAddress;

        yield* consumeCallRateLimit({ rule: "publicLinkFile", subject: address });

        return yield* servePublicLinkFile(path);
      }),
    )
    .handle(
      "recordPublicLinkOpen",
      Effect.fn("publicLinks.http.open")(function* ({ path: { token } }) {
        const address = yield* clientAddress;

        yield* consumeCallRateLimit({ rule: "publicLinkOpen", subject: address });
        yield* recordPublicLinkOpen(token);
      }),
    )
    .handle("startPublicLinkConversion", ({ path: { token } }) => startPublicLinkConversion(token)),
);

export const WorkspacePublicRecapsApiLive = HttpApiBuilder.group(
  Api,
  "WorkspacePublicRecaps",
  (handlers) =>
    handlers
      .handle("listWorkspacePublicRecaps", ({ urlParams }) =>
        withCallInfrastructureErrors(listWorkspacePublicRecaps(urlParams)),
      )
      .handle("countWorkspacePublicLinks", () =>
        withCallInfrastructureErrors(countWorkspacePublicLinks),
      )
      .handle("stopWorkspacePublicRecap", ({ path: { callId } }) =>
        withCallInfrastructureErrors(stopWorkspacePublicRecap(callId)),
      ),
);
