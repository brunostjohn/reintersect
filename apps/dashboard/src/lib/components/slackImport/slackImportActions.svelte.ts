import type {
  AnnounceRequest,
  BeginSlackImportOptions,
  CirclesConfirmation,
  ImportOptions,
  InvitePeopleOptions,
  KeepExportChoice,
  SlackImportActionName,
  StartedSlackImport,
  StartOverOptions,
} from "./types";
import { RpcClient } from "@effect/rpc";
import { type AnnounceSlackImportSuccess, SlackImportRPC } from "@reintersect/backend/client";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/sveltekit";
import { createMutation } from "@tanstack/svelte-query";
import { Effect, Match, Option, pipe } from "effect";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { strandedInviteFailures } from "$lib/components/slackImport/announce/partnerInvites";
import { useZeroMutation } from "$lib/components/zero";
import { API_URL } from "$lib/constants";
import { eq } from "$lib/effect";
import { httpProtocol } from "$lib/effect/httpProtocol";
import { ACTION_FAILURE_LINES } from "./copy";
import { failureFromErrorTag } from "./wizardSteps";

export class SlackImportRPCClient extends Effect.Service<SlackImportRPCClient>()(
  "@reintersect/dashboard/slackImport/SlackImportRPCClient",
  {
    scoped: RpcClient.make(SlackImportRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/slack-import`)],
  },
) {}

const reportFailure = (name: SlackImportActionName) => (error: unknown) => {
  captureException(error);
  toast.error(ACTION_FAILURE_LINES[name]);
};

export class SlackImportActions {
  #redirecting = $state(false);
  #exportImportId = $state<string | undefined>(undefined);
  #announceResult = $state.raw<typeof AnnounceSlackImportSuccess.Type | undefined>(undefined);
  #reconnectImportId = $state<string | undefined>(undefined);

  readonly #started = (
    { importId, authorizeUrl }: StartedSlackImport,
    { method, returnTo }: BeginSlackImportOptions,
  ) => {
    if (method === "export") {
      this.#exportImportId = importId;
      this.#completeOAuth.reset();
      if (returnTo) void goto(returnTo);
      return;
    }
    if (authorizeUrl === null) return;

    this.#redirecting = true;
    location.assign(authorizeUrl);
  };

  readonly #begin = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "begin"],
      mutationFn: ({ method, returnTo }: BeginSlackImportOptions) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.BeginSlackImport({ source: method, returnTo });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onSuccess: this.#started,
      onError: reportFailure("begin"),
    }),
  );

  readonly #startOver = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "startOver"],
      mutationFn: ({ importId, method, returnTo }: StartOverOptions) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          yield* client.DismissSlackImport({ importId });

          return yield* client.BeginSlackImport({ source: method, returnTo });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onSuccess: this.#started,
      onError: reportFailure("startOver"),
    }),
  );

  readonly #restart = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "restart"],
      mutationFn: ({ importId, method, returnTo }: StartOverOptions) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          yield* client.CancelSlackImport({ importId });

          return yield* client.BeginSlackImport({ source: method, returnTo });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onSuccess: this.#started,
      onError: reportFailure("restart"),
    }),
  );

  readonly #completeOAuth = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "completeOAuth"],
      mutationFn: (handoff: string) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.CompleteSlackOAuth({ handoff });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: (error) => {
        captureException(error);
      },
    }),
  );

  readonly #confirmCircles = useZeroMutation(() => ({
    mutator: mutators.slackImport.confirmCircles,
    settlement: "authoritative",
    errorMessage: ACTION_FAILURE_LINES.confirmCircles,
  }));

  readonly #invitePeople = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "invitePeople"],
      mutationFn: (payload: InvitePeopleOptions & { readonly importId: string }) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.InviteSlackPeople(payload);
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: reportFailure("invitePeople"),
    }),
  );

  readonly #announce = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "announce"],
      mutationFn: ({
        partnerLabels: _labels,
        ...payload
      }: AnnounceRequest & { readonly importId: string }) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.AnnounceSlackImport(payload);
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onMutate: () => {
        this.#announceResult = undefined;
      },
      onSuccess: (result, { partnerLabels }) => {
        this.#announceResult = result;
        for (const channel of strandedInviteFailures(result.results, partnerLabels)) {
          toast.error(m.slack_import_announce_partner_failed({ channel }));
        }
      },
      onError: reportFailure("announce"),
    }),
  );

  readonly #confirmOptions = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "confirmOptions"],
      mutationFn: (payload: ImportOptions & { readonly importId: string }) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.ConfirmSlackImportOptions(payload);
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: reportFailure("confirmOptions"),
    }),
  );

  readonly #retryProposal = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "retryProposal"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.RetrySlackCircleProposal({ importId });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: reportFailure("retryProposal"),
    }),
  );

  readonly #retry = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "retry"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.RetrySlackImport({ importId });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onMutate: () => {
        this.#reconnectImportId = undefined;
      },
      onError: (error, importId) => {
        if (error._tag === "SlackImportStateError" && error.expected === "reconnect") {
          this.#reconnectImportId = importId;
          return;
        }

        reportFailure("retry")(error);
      },
    }),
  );

  readonly #cancel = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "cancel"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.CancelSlackImport({ importId });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: reportFailure("cancel"),
    }),
  );

  readonly #dismiss = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "dismiss"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.DismissSlackImport({ importId });
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: reportFailure("dismiss"),
    }),
  );

  readonly #setKeepExport = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "setKeepExport"],
      mutationFn: (payload: KeepExportChoice) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* client.UpdateSlackImportRetention(payload);
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: reportFailure("setKeepExport"),
    }),
  );

  readonly #deleteExport = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["slackImport", "deleteExport"],
      mutationFn: (importIds: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          const client = yield* SlackImportRPCClient;

          return yield* Effect.forEach(
            importIds,
            (importId) => client.UpdateSlackImportRetention({ importId, keepExport: false }),
            { discard: true },
          );
        }).pipe(Effect.provide(SlackImportRPCClient.Default)),
      onError: (error) => {
        captureException(error);
        toast.error(m.settings_imports_delete_failed());
      },
    }),
  );

  readonly #keepExportChoice = $derived(
    Option.fromNullable(this.#setKeepExport.isError ? undefined : this.#setKeepExport.variables),
  );

  readonly #proposalRetriesExhausted = $derived(
    Option.fromNullable(this.#retryProposal.error).pipe(
      Option.filter(
        (error) =>
          error._tag === "EffectQueryFailure" &&
          error.failure._tag === "SlackImportStateError" &&
          error.failure.expected === "proposal retries remaining",
      ),
      Option.map(() => this.#retryProposal.variables ?? ""),
      Option.filter((importId) => importId.length > 0),
    ),
  );

  readonly #connectFailure = $derived(
    Option.fromNullable(this.#completeOAuth.error).pipe(
      Option.map((error) =>
        error._tag === "EffectQueryDefect" ? "failed" : failureFromErrorTag(error.failure._tag),
      ),
    ),
  );

  get redirecting() {
    return this.#redirecting;
  }

  get exportImportId() {
    return Option.fromNullable(this.#exportImportId);
  }

  get announceResult() {
    return Option.fromNullable(this.#announceResult);
  }

  get retryNeedsReconnect() {
    return Option.fromNullable(this.#reconnectImportId);
  }

  get proposalRetriesExhausted() {
    return this.#proposalRetriesExhausted;
  }

  get connectFailure() {
    return this.#connectFailure;
  }

  get completingOAuth() {
    return this.#completeOAuth.isPending;
  }

  get deletingExport() {
    return this.#deleteExport.isPending;
  }

  begin = (options: BeginSlackImportOptions) => this.#begin.mutate(options);

  completeOAuth = (handoff: string) => this.#completeOAuth.mutate(handoff);

  confirmCircles = (importId: string, confirmation: CirclesConfirmation) =>
    void this.#confirmCircles.mutate({ importId, ...confirmation });

  invitePeople = (importId: string, { personIds }: InvitePeopleOptions) =>
    this.#invitePeople.mutate({ importId, personIds });

  announce = (importId: string, request: AnnounceRequest) =>
    this.#announce.mutate({ importId, ...request });

  confirmOptions = (importId: string, options: ImportOptions) =>
    this.#confirmOptions.mutate({ importId, ...options });

  retryProposal = (importId: string) => this.#retryProposal.mutate(importId);

  keepExportChoice = (importId: string) =>
    pipe(
      this.#keepExportChoice,
      Option.filter((choice) => choice.importId === importId),
      Option.map((choice) => choice.keepExport),
    );

  setKeepExport = (importId: string, keepExport: boolean) =>
    this.#setKeepExport.mutate({ importId, keepExport });

  deleteExport = (importIds: ReadonlyArray<string>) => this.#deleteExport.mutate(importIds);

  retry = (importId: string) => this.#retry.mutate(importId);

  cancel = (importId: string) => this.#cancel.mutate(importId);

  dismiss = (importId: string) => this.#dismiss.mutate(importId);

  startOver = (importId: string, options: BeginSlackImportOptions) =>
    this.#startOver.mutate({ importId, ...options });

  restart = (importId: string, options: BeginSlackImportOptions) =>
    this.#restart.mutate({ importId, ...options });

  isPending = (name: SlackImportActionName) =>
    Match.value(name).pipe(
      Match.when("begin", () => this.#begin.isPending || this.#redirecting),
      Match.when("completeOAuth", () => this.#completeOAuth.isPending),
      Match.when("confirmCircles", () => this.#confirmCircles.isPending),
      Match.when("invitePeople", () => this.#invitePeople.isPending),
      Match.when("announce", () => this.#announce.isPending),
      Match.when("confirmOptions", () => this.#confirmOptions.isPending),
      Match.when("retryProposal", () => this.#retryProposal.isPending),
      Match.when("retry", () => this.#retry.isPending),
      Match.when("cancel", () => this.#cancel.isPending),
      Match.when("dismiss", () => this.#dismiss.isPending),
      Match.when("startOver", () => this.#startOver.isPending || this.#redirecting),
      Match.when("restart", () => this.#restart.isPending || this.#redirecting),
      Match.when("setKeepExport", () => this.#setKeepExport.isPending),
      Match.exhaustive,
    );
}

export const useSlackImportActions = () => new SlackImportActions();
