import { Effect, Layer, Schema } from "effect";
import { JsonObjectSchema } from "#backfills/central/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { makeRpc } from "#retoolRpc/make";
import { WaitlistStreamSchedulerLive } from "#services/waitlistStreamScheduler";
import { letSomeoneIn, revokeAccess, sendYoureInEmail } from "#waitlist/access";
import { approveDomain, listApprovedDomains, removeApprovedDomain } from "#waitlist/domains";
import { listWaitlist } from "#waitlist/entryList";
import { listInviteCodes } from "#waitlist/inviteCodeList";
import { createInviteCode, revokeInviteCode, updateInviteCode } from "#waitlist/inviteCodes";
import { authorizedRequest, waitlistRpcResult } from "#waitlist/rpcResult";
import {
  ApproveDomainRequest,
  CreateInviteCodeRequest,
  EmailRequest,
  EmptyRequest,
  IdRequest,
  LetSomeoneInRequest,
  ListInviteCodesRequest,
  ListWaitlistRequest,
  UpdateInviteCodeRequest,
} from "#waitlist/schemas";

const payload = Schema.Struct({
  request: Schema.propertySignature(JsonObjectSchema).annotations({
    title: "request",
    description:
      "The JSON request documented in the waitlist RPC reference of the retool-rpc skill. Use {} for the defaults.",
  }),
}).pipe(Schema.asSchema);

const strict = { onExcessProperty: "error" } as const;

const scheduling = WaitlistStreamSchedulerLive.pipe(
  Layer.provideMerge(BackgroundJobs.DefaultWithoutDependencies),
);

export const ListWaitlist = makeRpc({
  name: "ListWaitlist",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(
      ListWaitlistRequest,
      strict,
    )(request).pipe(Effect.flatMap(listWaitlist), waitlistRpcResult),
});

export const LetSomeoneIn = makeRpc({
  name: "LetSomeoneIn",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(LetSomeoneInRequest, { request, context }).pipe(
      Effect.flatMap(({ caller, input }) =>
        letSomeoneIn({ ...input, caller }).pipe(Effect.provide(scheduling)),
      ),
      waitlistRpcResult,
    ),
});

export const SendYoureInEmail = makeRpc({
  name: "SendYoureInEmail",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(EmailRequest, { request, context }).pipe(
      Effect.flatMap(({ caller, input }) =>
        sendYoureInEmail({ ...input, caller }).pipe(
          Effect.provide(BackgroundJobs.DefaultWithoutDependencies),
        ),
      ),
      waitlistRpcResult,
    ),
});

export const RevokeAccess = makeRpc({
  name: "RevokeAccess",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(EmailRequest, { request, context }).pipe(
      Effect.flatMap(({ input }) => revokeAccess(input)),
      waitlistRpcResult,
    ),
});

export const ListInviteCodes = makeRpc({
  name: "ListInviteCodes",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(
      ListInviteCodesRequest,
      strict,
    )(request).pipe(Effect.flatMap(listInviteCodes), waitlistRpcResult),
});

export const CreateInviteCode = makeRpc({
  name: "CreateInviteCode",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(CreateInviteCodeRequest, { request, context }).pipe(
      Effect.flatMap(({ caller, input }) => createInviteCode({ ...input, caller })),
      waitlistRpcResult,
    ),
});

export const UpdateInviteCode = makeRpc({
  name: "UpdateInviteCode",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(UpdateInviteCodeRequest, { request, context }).pipe(
      Effect.flatMap(({ input }) => updateInviteCode(input)),
      waitlistRpcResult,
    ),
});

export const RevokeInviteCode = makeRpc({
  name: "RevokeInviteCode",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(IdRequest, { request, context }).pipe(
      Effect.flatMap(({ input }) => revokeInviteCode(input)),
      waitlistRpcResult,
    ),
});

export const ListApprovedDomains = makeRpc({
  name: "ListApprovedDomains",
  payload,
  run: ({ request }) =>
    Schema.decodeUnknown(
      EmptyRequest,
      strict,
    )(request).pipe(Effect.zipRight(listApprovedDomains), waitlistRpcResult),
});

export const ApproveDomain = makeRpc({
  name: "ApproveDomain",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(ApproveDomainRequest, { request, context }).pipe(
      Effect.flatMap(({ caller, input }) => approveDomain({ ...input, caller })),
      waitlistRpcResult,
    ),
});

export const RemoveApprovedDomain = makeRpc({
  name: "RemoveApprovedDomain",
  payload,
  run: ({ request }, context) =>
    authorizedRequest(IdRequest, { request, context }).pipe(
      Effect.flatMap(({ input }) => removeApprovedDomain(input)),
      waitlistRpcResult,
    ),
});
