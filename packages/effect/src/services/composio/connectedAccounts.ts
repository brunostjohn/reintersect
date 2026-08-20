import type {
  Composio,
  ConnectedAccountListParams,
  ConnectedAccountListResponse,
  ConnectedAccountRefreshOptions,
  ConnectedAccountRetrieveResponse,
  CreateConnectedAccountLinkOptions,
  CreateConnectedAccountOptions,
  UpdateConnectedAccountAclParams,
} from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import type { Effect } from "effect";
import type {
  ConnectedAccountDeleteResponse,
  ConnectedAccountPatchResponse,
  ConnectedAccountRefreshResponse,
  ConnectedAccountUpdateStatusResponse,
} from "#services/composio/types";
import { ComposioConnectedAccountsCause, type ComposioError } from "#errors/index";
import { wrapComposioAsync } from "#services/composio/utils";

type ConnectedAccountsApi = Composio<VercelProvider>["connectedAccounts"];
type UpdateStatusParams = Parameters<ConnectedAccountsApi["updateStatus"]>[1];
type UpdateParams = Parameters<ConnectedAccountsApi["update"]>[1];

interface CreateConnectedAccountArgs {
  userId: string;
  authConfigId: string;
  options?: CreateConnectedAccountOptions;
}

interface LinkConnectedAccountArgs {
  userId: string;
  authConfigId: string;
  options?: CreateConnectedAccountLinkOptions;
}

export class ComposioConnectedAccounts {
  #composio;

  constructor(composio: Composio<VercelProvider>) {
    this.#composio = composio;
  }

  list(
    query?: ConnectedAccountListParams,
  ): Effect.Effect<ConnectedAccountListResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.list",
      message: "Failed to list connected accounts",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.list(query, { signal }),
    });
  }

  get(nanoid: string): Effect.Effect<ConnectedAccountRetrieveResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.get",
      message: "Failed to get connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.get(nanoid, { signal }),
    });
  }

  initiate({ userId, authConfigId, options }: CreateConnectedAccountArgs) {
    return wrapComposioAsync({
      operation: "connectedAccounts.initiate",
      message: "Failed to initiate connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) =>
        this.#composio.connectedAccounts.initiate(userId, authConfigId, options, { signal }),
    });
  }

  link({ userId, authConfigId, options }: LinkConnectedAccountArgs) {
    return wrapComposioAsync({
      operation: "connectedAccounts.link",
      message: "Failed to create connected account link",
      cause: ComposioConnectedAccountsCause,
      run: (signal) =>
        this.#composio.connectedAccounts.link(userId, authConfigId, options, { signal }),
    });
  }

  waitForConnection(
    connectedAccountId: string,
    timeout?: number,
  ): Effect.Effect<ConnectedAccountRetrieveResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.waitForConnection",
      message: "Failed to wait for connected account",
      cause: ComposioConnectedAccountsCause,
      run: () => this.#composio.connectedAccounts.waitForConnection(connectedAccountId, timeout),
    });
  }

  delete(nanoid: string): Effect.Effect<ConnectedAccountDeleteResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.delete",
      message: "Failed to delete connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.delete(nanoid, { signal }),
    });
  }

  refresh(
    nanoid: string,
    options?: ConnectedAccountRefreshOptions,
  ): Effect.Effect<ConnectedAccountRefreshResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.refresh",
      message: "Failed to refresh connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.refresh(nanoid, options, { signal }),
    });
  }

  updateStatus(
    nanoid: string,
    params: UpdateStatusParams,
  ): Effect.Effect<ConnectedAccountUpdateStatusResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.updateStatus",
      message: "Failed to update connected account status",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.updateStatus(nanoid, params, { signal }),
    });
  }

  enable(nanoid: string): Effect.Effect<ConnectedAccountUpdateStatusResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.enable",
      message: "Failed to enable connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.enable(nanoid, { signal }),
    });
  }

  disable(nanoid: string): Effect.Effect<ConnectedAccountUpdateStatusResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.disable",
      message: "Failed to disable connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.disable(nanoid, { signal }),
    });
  }

  patchBearerToken(
    nanoid: string,
    token: string,
  ): Effect.Effect<ConnectedAccountPatchResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.patchBearerToken",
      message: "Failed to patch connected account credentials",
      cause: ComposioConnectedAccountsCause,
      run: (signal) =>
        this.#composio
          .getClient()
          .connectedAccounts.patch(
            nanoid,
            { connection: { state: { authScheme: "BEARER_TOKEN", val: { token } } } },
            { signal },
          ),
    });
  }

  update(
    nanoid: string,
    params: UpdateParams,
  ): Effect.Effect<ConnectedAccountUpdateStatusResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.update",
      message: "Failed to update connected account",
      cause: ComposioConnectedAccountsCause,
      run: (signal) => this.#composio.connectedAccounts.update(nanoid, params, { signal }),
    });
  }

  updateAcl(
    nanoid: string,
    params: UpdateConnectedAccountAclParams,
  ): Effect.Effect<ConnectedAccountPatchResponse, ComposioError> {
    return wrapComposioAsync({
      operation: "connectedAccounts.updateAcl",
      message: "Failed to update connected account access control",
      cause: ComposioConnectedAccountsCause,
      run: () => this.#composio.connectedAccounts.updateAcl(nanoid, params),
    });
  }
}
