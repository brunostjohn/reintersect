import type { WorkspaceGranolaFolder } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { Effect, Redacted } from "effect";
import { analytics } from "$lib/analytics";
import { IntegrationsRPCClient, ReintersectClientRuntime } from "$lib/effect";

export type GranolaConnectStep = "key" | "folders" | "sync";
export type GranolaFoldersStatus = "loading" | "failed" | "ready";
export type GranolaSyncOutcome = "registered" | "plan" | "scope";

export interface GranolaCircleOption {
  readonly id: string;
  readonly name: string;
  readonly emoji: string | null;
}

export interface GranolaFolderChoice {
  readonly everyone: boolean;
  readonly circleIds: ReadonlySet<string>;
}

export interface GranolaFolderTarget {
  readonly folderId: string;
  readonly circleId: string | null;
  readonly chosen: boolean;
}

export const GRANOLA_KEY_REJECTED_LINE = m.settings_workspace_granola_key_rejected();
export const GRANOLA_KEY_FAILED_LINE = m.settings_workspace_granola_key_failed();
export const GRANOLA_REGISTER_FAILED_LINE = m.settings_workspace_granola_register_failed();

const connectWorkspace = (apiKey: string) =>
  ReintersectClientRuntime.runPromise(
    Effect.gen(function* () {
      const client = yield* IntegrationsRPCClient;

      yield* client.ConnectGranolaWorkspace({ apiKey: Redacted.make(apiKey) });
    }).pipe(
      Effect.as("verified" as const),
      Effect.catchTag("IntegrationError", ({ cause }) =>
        Effect.succeed(
          cause._tag === "IntegrationGrantRejectedCause"
            ? ("rejected" as const)
            : ("failed" as const),
        ),
      ),
    ),
  );

const listFolders = () =>
  ReintersectClientRuntime.runPromise(
    Effect.gen(function* () {
      const client = yield* IntegrationsRPCClient;

      return yield* client.ListGranolaFolders();
    }),
  );

const registerWebhook = () =>
  ReintersectClientRuntime.runPromise(
    Effect.gen(function* () {
      const client = yield* IntegrationsRPCClient;

      return yield* client.RegisterGranolaWebhook();
    }),
  );

class GranolaConnectStore {
  #open = $state(false);
  #step = $state<GranolaConnectStep>("key");

  #verifying = $state(false);
  #keyError = $state<string | null>(null);

  #folders = $state<readonly WorkspaceGranolaFolder[]>([]);
  #foldersStatus = $state<GranolaFoldersStatus>("ready");

  #registering = $state(false);
  #syncOutcome = $state<GranolaSyncOutcome | null>(null);
  #syncError = $state<string | null>(null);

  get open() {
    return this.#open;
  }

  get step() {
    return this.#step;
  }

  get verifying() {
    return this.#verifying;
  }

  get keyError() {
    return this.#keyError;
  }

  get folders() {
    return this.#folders;
  }

  get foldersStatus() {
    return this.#foldersStatus;
  }

  get registering() {
    return this.#registering;
  }

  get syncOutcome() {
    return this.#syncOutcome;
  }

  get syncError() {
    return this.#syncError;
  }

  loadFolders = async () => {
    this.#foldersStatus = "loading";

    const page = await listFolders().catch(() => null);

    if (page === null) {
      this.#foldersStatus = "failed";
      return;
    }

    this.#folders = page.folders;
    this.#foldersStatus = "ready";
  };

  start = () => {
    this.#step = "key";
    this.#keyError = null;
    this.#syncOutcome = null;
    this.#syncError = null;
    this.#open = true;
  };

  setOpen = (open: boolean) => {
    this.#open = open;
  };

  verify = async (apiKey: string) => {
    if (this.#verifying) return;

    this.#verifying = true;
    this.#keyError = null;

    const outcome = await connectWorkspace(apiKey).catch(() => "failed" as const);

    this.#verifying = false;

    if (outcome === "failed") {
      this.#keyError = GRANOLA_KEY_FAILED_LINE;
      return;
    }

    analytics.capture("granola_connect_step", { step: "key", outcome });

    if (outcome === "rejected") {
      this.#keyError = GRANOLA_KEY_REJECTED_LINE;
      return;
    }

    this.#step = "folders";
    await this.loadFolders();
  };

  continueFromFolders = (linked: boolean) => {
    analytics.capture("granola_connect_step", {
      step: "folders",
      outcome: linked ? "linked" : "skipped",
    });

    this.#step = "sync";
  };

  register = async () => {
    if (this.#registering) return;

    this.#registering = true;
    this.#syncError = null;

    const registration = await registerWebhook().catch(() => null);

    this.#registering = false;

    if (registration === null) {
      this.#syncError = GRANOLA_REGISTER_FAILED_LINE;
      return;
    }

    const outcome: GranolaSyncOutcome = registration.registered
      ? "registered"
      : (registration.reason ?? "plan");

    this.#syncOutcome = outcome;
    analytics.capture("granola_connect_step", { step: "sync", outcome });
  };

  finish = () => {
    if (this.#syncOutcome === null) {
      analytics.capture("granola_connect_step", { step: "sync", outcome: "skipped" });
    }

    this.#open = false;
  };
}

export const useGranolaConnect = () => new GranolaConnectStore();
