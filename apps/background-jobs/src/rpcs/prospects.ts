import { Effect, Schema } from "effect";
import { JsonObjectSchema } from "#backfills/central/types";
import { makeRpc } from "#retoolRpc/make";
import { listProspectCircles } from "#waitlist/prospectCircleList";
import { linkProspectCircle, unlinkProspectCircle } from "#waitlist/prospectCircles";
import { authorizedRequest, waitlistRpcResult } from "#waitlist/rpcResult";
import {
  CircleRequest,
  LinkProspectCircleRequest,
  ListProspectCirclesRequest,
} from "#waitlist/schemas";

const payload = Schema.Struct({
  request: Schema.propertySignature(JsonObjectSchema).annotations({
    title: "request",
    description:
      "The JSON request documented in the prospect circle RPC reference of the retool-rpc skill. Use {} for the defaults.",
  }),
}).pipe(Schema.asSchema);

export const ListProspectCircles = makeRpc({
  name: "ListProspectCircles",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(ListProspectCirclesRequest, { onExcessProperty: "error" })(request).pipe(
      Effect.flatMap(listProspectCircles),
      waitlistRpcResult,
    ),
});

export const LinkProspectCircle = makeRpc({
  name: "LinkProspectCircle",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(LinkProspectCircleRequest, { request, context }).pipe(
      Effect.flatMap(({ caller, input }) => linkProspectCircle({ ...input, caller })),
      waitlistRpcResult,
    ),
});

export const UnlinkProspectCircle = makeRpc({
  name: "UnlinkProspectCircle",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(CircleRequest, { request, context }).pipe(
      Effect.flatMap(({ input }) => unlinkProspectCircle(input)),
      waitlistRpcResult,
    ),
});
