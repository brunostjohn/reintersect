export type McpAuth = "oauth" | "reintersect" | "none";

export interface ReintersectCaller {
  readonly memberId: string;
  readonly workspaceId: string;
  readonly installId: string;
  readonly appId: string;
  readonly tokenId: string;
  readonly agentConversationId?: string;
}

export interface ReintersectAuthInfo {
  readonly token: string;
  readonly clientId: string;
  readonly scopes: Array<string>;
  readonly expiresAt: number;
  readonly resource: URL;
  readonly extra: { readonly reintersect: ReintersectCaller };
}

export interface McpRequestExtra {
  readonly authInfo?: ReintersectAuthInfo;
}

export type McpFetchHandler = (
  request: Request,
  extra?: McpRequestExtra,
) => Response | PromiseLike<Response>;

export type McpHandler =
  | McpFetchHandler
  | {
      readonly fetch: (
        request: Request,
        extra?: McpRequestExtra,
      ) => Response | PromiseLike<Response>;
    };

export interface VerifyReintersectTokenOptions {
  readonly audience: string;
  readonly appId?: string | undefined;
  readonly issuer?: string;
  readonly fetch?: typeof globalThis.fetch;
}

export type ReintersectTokenVerifier = (
  request: Request,
  bearer?: string,
) => Promise<ReintersectAuthInfo | undefined>;
