import type { APIRequestContext } from "@playwright/test";

export const PUBLIC_API_BASE_URL = process.env.BACKEND_URL ?? "http://localhost:3007";

export interface PublicApiKey {
  readonly access: "read" | "readWrite";
  readonly id: string;
  readonly key: string;
}

export interface PublicApiKeys {
  readonly read: PublicApiKey;
  readonly readWrite: PublicApiKey;
  readonly revocable: PublicApiKey;
  readonly revoke: (key: PublicApiKey) => Promise<void>;
}

export interface PublicApiGraph {
  readonly assetName: string;
  readonly circleId: string;
  readonly circleSlug: string;
  readonly conversationId: string;
  readonly conversationIds: ReadonlyArray<string>;
  readonly foreignReplyId: string;
  readonly hiddenCircleId: string;
  readonly hiddenCircleSlug: string;
  readonly hiddenConversationId: string;
  readonly hiddenReplyId: string;
  readonly token: string;
}

export interface PublicApiFixtures {
  readonly authRequest: APIRequestContext;
  readonly publicApiGraph: PublicApiGraph;
  readonly publicApiKeys: PublicApiKeys;
}
