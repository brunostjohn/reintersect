import type { AgentPreviewSource } from "$lib/analytics/types";

export interface ConversationAppPreview {
  readonly appId: string;
  readonly assistantMessageId: string;
  readonly createdAt: number;
  readonly stepIndex: number;
  readonly partIndex: number;
}

export interface ConversationApp {
  readonly appId: string;
  readonly name: string;
  readonly iconAssetId: string | null;
  readonly iconTransformedAt: number | null;
}

export interface AppTabOpenRequest {
  readonly appId?: string;
  readonly source: AgentPreviewSource;
}

export interface AppTabOpener {
  readonly canOpen: (appId: string) => boolean;
  readonly open: (request: AppTabOpenRequest) => boolean;
}
