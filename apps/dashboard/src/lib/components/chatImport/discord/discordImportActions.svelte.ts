import type { BeginDiscordImportSuccess } from "@reintersect/backend/client";
import type { ChatImportMethod } from "$lib/components/chatImport/types";
import type {
  AllowDiscordPeopleOptions,
  AnnounceDiscordOptions,
  ConfirmDiscordPeopleOptions,
  DiscordActionName,
  DiscordBeginRequest,
  DiscordReconnectRequest,
  DiscordReplaceRequest,
  UpdateDiscordJoinLinkOptions,
} from "./types";
import { captureException } from "@sentry/sveltekit";
import { createMutation } from "@tanstack/svelte-query";
import { Effect, Match, Option } from "effect";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { ChatImportRPCClient } from "$lib/components/chatImport/chatImportRpcClient";
import { pairingFailureLine } from "$lib/components/chatImport/discord/people/confirmFailure";
import { eq } from "$lib/effect";
import { DISCORD_ACTION_FAILURE_LINES } from "./discordCopy";

const reportDiscordFailure =
  (name: keyof typeof DISCORD_ACTION_FAILURE_LINES) => (error: unknown) => {
    captureException(error);
    toast.error(DISCORD_ACTION_FAILURE_LINES[name]);
  };

export class DiscordImportActions {
  #discordRedirecting = $state(false);
  #discordExportImportId = $state<string | undefined>(undefined);

  readonly #redirectToDiscord = (installUrl: string) => {
    this.#discordRedirecting = true;
    location.assign(installUrl);
  };

  readonly #discordStarted = (
    { importId, installUrl }: typeof BeginDiscordImportSuccess.Type,
    { returnTo }: DiscordBeginRequest,
  ) =>
    Option.match(installUrl, {
      onNone: () => {
        this.#discordExportImportId = importId;
        this.#completeDiscordInstall.reset();
        if (returnTo) void goto(returnTo);
      },
      onSome: this.#redirectToDiscord,
    });

  readonly #beginDiscord = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "beginDiscord"],
      mutationFn: (request: DiscordBeginRequest) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.BeginDiscordImport(request);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: this.#discordStarted,
      onError: reportDiscordFailure("beginDiscord"),
    }),
  );

  readonly #startOverDiscord = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "startOverDiscord"],
      mutationFn: ({ importId, ...request }: DiscordReplaceRequest) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          yield* client.DismissChatImport({ importId });

          return yield* client.BeginDiscordImport(request);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: this.#discordStarted,
      onError: reportDiscordFailure("startOverDiscord"),
    }),
  );

  readonly #restartDiscord = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "restartDiscord"],
      mutationFn: ({ importId, ...request }: DiscordReplaceRequest) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          yield* client.CancelChatImport({ importId });

          return yield* client.BeginDiscordImport(request);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: this.#discordStarted,
      onError: reportDiscordFailure("restartDiscord"),
    }),
  );

  readonly #reconnectDiscord = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "reconnectDiscord"],
      mutationFn: (request: DiscordReconnectRequest) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.ReconnectDiscordImport(request);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onSuccess: ({ installUrl }) => this.#redirectToDiscord(installUrl),
      onError: reportDiscordFailure("reconnectDiscord"),
    }),
  );

  readonly #completeDiscordInstall = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "completeDiscordInstall"],
      mutationFn: (handoff: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.CompleteDiscordInstall({ handoff });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: (error) => {
        captureException(error);
      },
    }),
  );

  readonly #confirmDiscordPeople = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "confirmDiscordPeople"],
      mutationFn: (payload: ConfirmDiscordPeopleOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.ConfirmDiscordPeople(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: (error) =>
        Option.match(pairingFailureLine(error), {
          onNone: () => reportDiscordFailure("confirmDiscordPeople")(error),
          onSome: (line) => toast.error(line),
        }),
    }),
  );

  readonly #announceDiscord = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "announceDiscord"],
      mutationFn: (payload: AnnounceDiscordOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.AnnounceDiscordImport(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: (error) => {
        captureException(error);
      },
    }),
  );

  readonly #skipDiscordAnnouncement = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "skipDiscordAnnouncement"],
      mutationFn: (importId: string) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.SkipDiscordAnnouncement({ importId });
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportDiscordFailure("skipDiscordAnnouncement"),
    }),
  );

  readonly #updateDiscordJoinLink = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "updateDiscordJoinLink"],
      mutationFn: (payload: UpdateDiscordJoinLinkOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.UpdateDiscordJoinLink(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportDiscordFailure("updateDiscordJoinLink"),
    }),
  );

  readonly #allowDiscordPeople = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "allowDiscordPeople"],
      mutationFn: (payload: AllowDiscordPeopleOptions) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.AllowDiscordPeople(payload);
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: reportDiscordFailure("allowDiscordPeople"),
    }),
  );

  readonly #discordConnectFailure = $derived(
    Option.fromNullable(this.#completeDiscordInstall.error).pipe(
      Option.map((error) =>
        error._tag === "EffectQueryFailure" &&
        error.failure._tag === "DiscordInstallHandoffInvalidError"
          ? ("expired" as const)
          : ("failed" as const),
      ),
    ),
  );

  get discordRedirecting() {
    return this.#discordRedirecting;
  }

  get discordExportImportId() {
    return Option.fromNullable(this.#discordExportImportId);
  }

  get discordConnectFailure() {
    return this.#discordConnectFailure;
  }

  get completingDiscordInstall() {
    return this.#completeDiscordInstall.isPending;
  }

  get discordPeopleResult() {
    return Option.fromNullable(this.#confirmDiscordPeople.data);
  }

  beginDiscord = (source: ChatImportMethod, returnTo?: string) =>
    this.#beginDiscord.mutate({ source, returnTo });

  completeDiscordInstall = (handoff: string) => this.#completeDiscordInstall.mutate(handoff);

  startOverDiscord = (request: DiscordReplaceRequest) => this.#startOverDiscord.mutate(request);

  restartDiscord = (request: DiscordReplaceRequest) => this.#restartDiscord.mutate(request);

  reconnectDiscord = (importId: string, returnTo?: string) =>
    this.#reconnectDiscord.mutate({ importId, returnTo });

  confirmDiscordPeople = (payload: ConfirmDiscordPeopleOptions) =>
    this.#confirmDiscordPeople.mutate(payload);

  announceDiscord = (payload: AnnounceDiscordOptions) => this.#announceDiscord.mutate(payload);

  skipDiscordAnnouncement = (importId: string) => this.#skipDiscordAnnouncement.mutate(importId);

  updateDiscordJoinLink = (payload: UpdateDiscordJoinLinkOptions) =>
    this.#updateDiscordJoinLink.mutate(payload);

  allowDiscordPeople = (payload: AllowDiscordPeopleOptions) =>
    this.#allowDiscordPeople.mutate(payload);

  isDiscordPending = (name: DiscordActionName) =>
    Match.value(name).pipe(
      Match.when("beginDiscord", () => this.#beginDiscord.isPending || this.#discordRedirecting),
      Match.when("completeDiscordInstall", () => this.#completeDiscordInstall.isPending),
      Match.when(
        "reconnectDiscord",
        () => this.#reconnectDiscord.isPending || this.#discordRedirecting,
      ),
      Match.when("confirmDiscordPeople", () => this.#confirmDiscordPeople.isPending),
      Match.when("announceDiscord", () => this.#announceDiscord.isPending),
      Match.when("skipDiscordAnnouncement", () => this.#skipDiscordAnnouncement.isPending),
      Match.when("updateDiscordJoinLink", () => this.#updateDiscordJoinLink.isPending),
      Match.when("allowDiscordPeople", () => this.#allowDiscordPeople.isPending),
      Match.when(
        "startOverDiscord",
        () => this.#startOverDiscord.isPending || this.#discordRedirecting,
      ),
      Match.when(
        "restartDiscord",
        () => this.#restartDiscord.isPending || this.#discordRedirecting,
      ),
      Match.exhaustive,
    );
}
