import type { IntegrationBlockSource } from "@reintersect/database/generatedClient";
import type { IntegrationBlockJsonObject, IntegrationBlockOrigin } from "./types";
import { Effect } from "effect";
import { enqueueAppLifecycleDelivery } from "#services/apps/delivery/lifecycle";
import { manifestSubscribesTo } from "#services/apps/registry/manifestEvents";

const BLOCK_ORIGINS = {
  Slash: "insert",
  Agent: "agent",
  Api: "insert",
  MessageAction: "insert",
  Clone: "clone",
  Playground: "insert",
  Command: "insert",
} as const satisfies Record<IntegrationBlockSource, IntegrationBlockOrigin>;

interface BlockCreatedOptions {
  readonly installId: string;
  readonly manifest: unknown;
  readonly block: {
    readonly id: string;
    readonly blockType: string;
    readonly insertSource: IntegrationBlockSource;
    readonly props: IntegrationBlockJsonObject;
    readonly state: IntegrationBlockJsonObject;
    readonly revision: number;
    readonly teamId: string | null;
    readonly postId: string | null;
    readonly commentId: string | null;
  };
}

export const enqueueBlockCreated = Effect.fn("integrationBlocks.enqueueCreated")(
  ({ installId, manifest, block }: BlockCreatedOptions) =>
    enqueueAppLifecycleDelivery({
      installId,
      event: {
        type: "block.created",
        data: {
          block: {
            id: block.id,
            type: block.blockType,
            props: block.props,
            state: block.state,
            version: block.revision,
            circleId: block.teamId,
            conversationId: block.postId,
            replyId: block.commentId,
          },
          origin: BLOCK_ORIGINS[block.insertSource],
        },
      },
    }).pipe(
      Effect.asVoid,
      Effect.when(() => manifestSubscribesTo(manifest, "block.created")),
    ),
);

interface BlockRemovedOptions {
  readonly installId: string;
  readonly manifest: unknown;
  readonly block: { readonly id: string; readonly blockType: string; readonly revision: number };
}

export const enqueueBlockRemoved = Effect.fn("integrationBlocks.enqueueRemoved")(
  ({ installId, manifest, block }: BlockRemovedOptions) =>
    enqueueAppLifecycleDelivery({
      installId,
      event: {
        type: "block.removed",
        data: { block: { id: block.id, type: block.blockType, version: block.revision } },
      },
    }).pipe(
      Effect.asVoid,
      Effect.when(() => manifestSubscribesTo(manifest, "block.removed")),
    ),
);
