import { Effect } from "effect";
import { SlackImportRPC } from "#rpc";
import { announceSlackImport } from "#slackImport/announce";
import { completeSlackExportPart, reserveSlackExportPart } from "#slackImport/exportParts";
import { beginSlackImport, completeSlackOAuth } from "#slackImport/oauth";
import {
  cancelSlackImport,
  confirmSlackImportOptions,
  dismissSlackImport,
  retrySlackCircleProposal,
} from "#slackImport/options";
import { confirmSlackImportPartners } from "#slackImport/partners";
import { inviteSlackPeople } from "#slackImport/people";
import { updateSlackImportRetention } from "#slackImport/retention";
import { retrySlackImport } from "#slackImport/retry";

const logFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logError(`Failed to handle slackImport.${operation}`, { cause }),
      ),
    );

export const SlackImportRPCLive = SlackImportRPC.toLayer({
  BeginSlackImport: (payload) => beginSlackImport(payload).pipe(logFailure("begin")),
  CompleteSlackOAuth: ({ handoff }) =>
    completeSlackOAuth(handoff).pipe(logFailure("completeOAuth")),
  ReserveSlackExportPart: (payload) =>
    reserveSlackExportPart(payload).pipe(logFailure("reserveExportPart")),
  CompleteSlackExportPart: ({ partId }) =>
    completeSlackExportPart(partId).pipe(logFailure("completeExportPart")),
  RetrySlackCircleProposal: ({ importId }) =>
    retrySlackCircleProposal(importId).pipe(logFailure("retryCircleProposal")),
  InviteSlackPeople: (payload, { headers }) =>
    inviteSlackPeople({ ...payload, headers }).pipe(logFailure("invitePeople")),
  ConfirmSlackImportPartners: (payload) =>
    confirmSlackImportPartners(payload).pipe(logFailure("confirmPartners")),
  AnnounceSlackImport: (payload) => announceSlackImport(payload).pipe(logFailure("announce")),
  ConfirmSlackImportOptions: (payload) =>
    confirmSlackImportOptions(payload).pipe(logFailure("confirmOptions")),
  RetrySlackImport: ({ importId }) => retrySlackImport(importId).pipe(logFailure("retry")),
  CancelSlackImport: ({ importId }) => cancelSlackImport(importId).pipe(logFailure("cancel")),
  DismissSlackImport: ({ importId }) => dismissSlackImport(importId).pipe(logFailure("dismiss")),
  UpdateSlackImportRetention: (payload) =>
    updateSlackImportRetention(payload).pipe(logFailure("updateRetention")),
});
