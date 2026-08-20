import type { Composio } from "@composio/core";
import type { VercelProvider } from "@composio/vercel";
import type {
  AuthConfigDeleteResponse,
  ConnectedAccountDeleteResponse,
  ConnectedAccountPatchResponse,
  ConnectedAccountRefreshResponse,
  ConnectedAccountUpdateStatusResponse,
  ToolGetInputResponse,
  ToolkitListResponse,
  ToolProxyResponse,
} from "#services/composio/types";
import { describe, expectTypeOf, it } from "vitest";

type Api = Composio<VercelProvider>;
type RawClient = ReturnType<Api["getClient"]>;
type ConnectedAccountsApi = Api["connectedAccounts"];

describe("composio response mirrors", () => {
  it("matches the connected account responses of the installed composio version", () => {
    expectTypeOf<ConnectedAccountDeleteResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["delete"]>>
    >();
    expectTypeOf<ConnectedAccountRefreshResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["refresh"]>>
    >();
    expectTypeOf<ConnectedAccountUpdateStatusResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["updateStatus"]>>
    >();
    expectTypeOf<ConnectedAccountUpdateStatusResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["enable"]>>
    >();
    expectTypeOf<ConnectedAccountUpdateStatusResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["disable"]>>
    >();
    expectTypeOf<ConnectedAccountUpdateStatusResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["update"]>>
    >();
    expectTypeOf<ConnectedAccountPatchResponse>().toEqualTypeOf<
      Awaited<ReturnType<ConnectedAccountsApi["updateAcl"]>>
    >();
    expectTypeOf<ConnectedAccountPatchResponse>().toEqualTypeOf<
      Awaited<ReturnType<RawClient["connectedAccounts"]["patch"]>>
    >();
  });

  it("matches the auth config responses of the installed composio version", () => {
    expectTypeOf<AuthConfigDeleteResponse>().toEqualTypeOf<
      Awaited<ReturnType<Api["authConfigs"]["delete"]>>
    >();
  });

  it("matches the toolkit responses of the installed composio version", () => {
    expectTypeOf<ToolkitListResponse>().toEqualTypeOf<
      Awaited<ReturnType<RawClient["toolkits"]["list"]>>
    >();
  });

  it("matches the tool responses of the installed composio version", () => {
    expectTypeOf<ToolGetInputResponse>().toEqualTypeOf<
      Awaited<ReturnType<Api["tools"]["getInput"]>>
    >();
    expectTypeOf<ToolProxyResponse>().toEqualTypeOf<
      Awaited<ReturnType<Api["tools"]["proxyExecute"]>>
    >();
  });
});
