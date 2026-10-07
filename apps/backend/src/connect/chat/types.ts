import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { Effect, Option } from "effect";

export interface ChatPeerRef {
  readonly id: string;
  readonly kind: ConnectChatProvider;
}

export interface ChatPeerPlan {
  readonly peerId: string;
  readonly resume: boolean;
  readonly staleWebhookId: Option.Option<string>;
  readonly replaced: ReadonlyArray<ChatPeerRef>;
}

export interface RetiredChatChannel {
  readonly installation: {
    readonly id: string;
    readonly externalWorkspaceId: string;
    readonly appId: string;
  };
  readonly release: Effect.Effect<void>;
}
