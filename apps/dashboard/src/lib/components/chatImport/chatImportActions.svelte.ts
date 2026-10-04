import type { AnnounceChatImportSuccess } from "@reintersect/backend/client";
import type { DiscordActionName } from "$lib/components/chatImport/discord/types";
import type {
  AnnounceRequest,
  BeginChatImportOptions,
  ChatImportActionName,
  CirclesConfirmation,
  ImportOptions,
  InvitePeopleOptions,
  KeepExportChoice,
  ReplaceImportOptions,
  StartedChatImport,
  StartOverOptions,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/sveltekit";
import { createMutation } from "@tanstack/svelte-query";
import { Effect, Match, Option, pipe, Schema } from "effect";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { strandedInviteFailures } from "$lib/components/chatImport/announce/partnerInvites";
import { DiscordImportActions } from "$lib/components/chatImport/discord/discordImportActions.svelte";
import { useZeroMutation } from "$lib/components/zero";
import { eq } from "$lib/effect";
import { ChatImportRPCClient } from "./chatImportRpcClient";
import { ACTION_FAILURE_LINES } from "./copy";
import { failureFromErrorTag } from "./wizardSteps";

const isSlackBotMissing = Schema.is(
  Schema.TaggedStruct("EffectQueryFailure", {
    failure: Schema.TaggedStruct("SlackBotMissingError", {}),
  }),
);

const reportFailure = (name: ChatImportActionName) => (error: unknown) => {
  captureException(error);
  toast.error(ACTION_FAILURE_LINES[name]);
};

export class ChatImportActions extends DiscordImportActions {
  #redirecting = $state(false);
  #exportImportId = $state<string | undefined>(undefined);
  #announceResult = $state.raw<typeof AnnounceChatImportSuccess.Type | undefined>(undefined);
  #reconnectImportId = $state<string | undefined>(undefined);

  readonly #started = (
    { importId, authorizeUrl }: StartedChatImport,
    { method, returnTo }: BeginChatImportOptions,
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
      mutationKey: ["chatImport", "begin"],
      mutationFn: ({ method, returnTo }: BeginChatImportOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.BeginChatImport({ source: method, returnTo });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: this.#started,
      onError: reportFailure("begin"),
    }),
  );

  readonly #startOver = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "startOver"],
      mutationFn: ({ importId, method, returnTo }: StartOverOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          yield* client.DismissChatImport({ importId });

          return yield* client.BeginChatImport({ source: method, returnTo });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: this.#started,
      onError: reportFailure("startOver"),
    }),
  );

  readonly #restart = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "restart"],
      mutationFn: ({ importId, method, returnTo }: StartOverOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          yield* client.CancelChatImport({ importId });

          return yield* client.BeginChatImport({ source: method, returnTo });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: this.#started,
      onError: reportFailure("restart"),
    }),
  );

  readonly #completeOAuth = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "completeOAuth"],
      mutationFn: (handoff: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.CompleteSlackOAuth({ handoff });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: (error) => {
        captureException(error);
      },
    }),
  );

  readonly #confirmCircles = useZeroMutation(() => ({
    mutator: mutators.chatImport.confirmCircles,
    settlement: "authoritative",
    errorMessage: ACTION_FAILURE_LINES.confirmCircles,
  }));

  readonly #invitePeople = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "invitePeople"],
      mutationFn: (payload: InvitePeopleOptions & { readonly importId: string }) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.InviteChatImportPeople(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportFailure("invitePeople"),
    }),
  );

  readonly #announce = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "announce"],
      mutationFn: ({
        partnerLabels: _labels,
        ...payload
      }: AnnounceRequest & { readonly importId: string }) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.AnnounceChatImport(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onMutate: () => {
        this.#announceResult = undefined;
      },
      onSuccess: (result, { partnerLabels }) => {
        this.#announceResult = result;
        for (const channel of strandedInviteFailures(result.results, partnerLabels)) {
          toast.error(m.chat_import_announce_partner_failed({ channel }));
        }
      },
      onError: (error) => {
        if (isSlackBotMissing(error)) return;

        reportFailure("announce")(error);
      },
    }),
  );

  readonly #confirmOptions = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "confirmOptions"],
      mutationFn: (payload: ImportOptions & { readonly importId: string }) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.ConfirmChatImportOptions(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportFailure("confirmOptions"),
    }),
  );

  readonly #retryProposal = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "retryProposal"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.RetryChatImportCircleProposal({ importId });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportFailure("retryProposal"),
    }),
  );

  readonly #retry = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "retry"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.RetryChatImport({ importId });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onMutate: () => {
        this.#reconnectImportId = undefined;
      },
      onError: (error, importId) => {
        if (error._tag === "ChatImportStateError" && error.expected === "reconnect") {
          this.#reconnectImportId = importId;
          return;
        }

        reportFailure("retry")(error);
      },
    }),
  );

  readonly #cancel = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "cancel"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.CancelChatImport({ importId });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportFailure("cancel"),
    }),
  );

  readonly #dismiss = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "dismiss"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.DismissChatImport({ importId });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportFailure("dismiss"),
    }),
  );

  readonly #setKeepExport = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "setKeepExport"],
      mutationFn: (payload: KeepExportChoice) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.UpdateChatImportRetention(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportFailure("setKeepExport"),
    }),
  );

  readonly #deleteExport = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "deleteExport"],
      mutationFn: (importIds: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* Effect.forEach(
            importIds,
            (importId) => client.UpdateChatImportRetention({ importId, keepExport: false }),
            { discard: true },
          );
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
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
          error.failure._tag === "ChatImportStateError" &&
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

  begin = (options: BeginChatImportOptions) => this.#begin.mutate(options);

  completeOAuth = (handoff: string) => this.#completeOAuth.mutate(handoff);

  confirmCircles = (importId: string, confirmation: CirclesConfirmation) =>
    void this.#confirmCircles.mutate({ importId, ...confirmation });

  invitePeople = (importId: string, options: InvitePeopleOptions) =>
    this.#invitePeople.mutate({ importId, ...options });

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

  startOver = (importId: string, { provider, method, returnTo }: ReplaceImportOptions) =>
    provider === "discord"
      ? this.startOverDiscord({ importId, source: method, returnTo })
      : this.#startOver.mutate({ importId, method, returnTo });

  restart = (importId: string, { provider, method, returnTo }: ReplaceImportOptions) =>
    provider === "discord"
      ? this.restartDiscord({ importId, source: method, returnTo })
      : this.#restart.mutate({ importId, method, returnTo });

  isPending = (name: ChatImportActionName | DiscordActionName) =>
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
      Match.when(
        "startOver",
        () =>
          this.#startOver.isPending ||
          this.#redirecting ||
          this.isDiscordPending("startOverDiscord"),
      ),
      Match.when(
        "restart",
        () =>
          this.#restart.isPending || this.#redirecting || this.isDiscordPending("restartDiscord"),
      ),
      Match.when("setKeepExport", () => this.#setKeepExport.isPending),
      Match.orElse(this.isDiscordPending),
    );
}

export const useChatImportActions = () => new ChatImportActions();
