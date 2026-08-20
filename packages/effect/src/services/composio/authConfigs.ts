import type {
  AuthConfigListParams,
  AuthConfigUpdateParams,
  Composio,
  CreateAuthConfigParams,
} from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import type { Effect } from "effect";
import type { AuthConfigDeleteResponse } from "#services/composio/types";
import { ComposioAuthConfigsCause, type ComposioError } from "#errors/index";
import { wrapComposioAsync } from "#services/composio/utils";

export class ComposioAuthConfigs {
  #composio;

  constructor(composio: Composio<VercelProvider>) {
    this.#composio = composio;
  }

  list(query?: AuthConfigListParams) {
    return wrapComposioAsync({
      operation: "authConfigs.list",
      message: "Failed to list auth configs",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.list(query, { signal }),
    });
  }

  create(toolkit: string, options?: CreateAuthConfigParams) {
    return wrapComposioAsync({
      operation: "authConfigs.create",
      message: "Failed to create auth config",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.create(toolkit, options, { signal }),
    });
  }

  get(nanoid: string) {
    return wrapComposioAsync({
      operation: "authConfigs.get",
      message: "Failed to get auth config",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.get(nanoid, { signal }),
    });
  }

  update(nanoid: string, data: AuthConfigUpdateParams) {
    return wrapComposioAsync({
      operation: "authConfigs.update",
      message: "Failed to update auth config",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.update(nanoid, data, { signal }),
    });
  }

  delete(nanoid: string): Effect.Effect<AuthConfigDeleteResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "authConfigs.delete",
      message: "Failed to delete auth config",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.delete(nanoid, { signal }),
    });
  }

  updateStatus(status: "ENABLED" | "DISABLED", nanoid: string) {
    return wrapComposioAsync({
      operation: "authConfigs.updateStatus",
      message: "Failed to update auth config status",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.updateStatus(status, nanoid, { signal }),
    });
  }

  enable(nanoid: string) {
    return wrapComposioAsync({
      operation: "authConfigs.enable",
      message: "Failed to enable auth config",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.enable(nanoid, { signal }),
    });
  }

  disable(nanoid: string) {
    return wrapComposioAsync({
      operation: "authConfigs.disable",
      message: "Failed to disable auth config",
      cause: ComposioAuthConfigsCause,
      run: (signal) => this.#composio.authConfigs.disable(nanoid, { signal }),
    });
  }
}
