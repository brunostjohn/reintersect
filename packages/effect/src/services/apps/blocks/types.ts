import type { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import type { IntegrationBlockAudienceKind } from "@reintersect/database/generatedClient";
import type { Effect, Option } from "effect";
import type { IntegrationBlockRenderInvalidError } from "./errors";

export type IntegrationBlockJsonObject = typeof ReintersectAppJsonObjectSchema.Type;

export interface IntegrationBlockTreeMark {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown };
}

export interface IntegrationBlockTreeNode {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown };
  readonly content?: ReadonlyArray<IntegrationBlockTreeNode>;
  readonly marks?: ReadonlyArray<IntegrationBlockTreeMark>;
  readonly text?: string;
}

export interface IntegrationBlockTree {
  readonly type: "uiBlock";
  readonly attrs: { readonly catalog: 1; readonly summary: string };
  readonly content: ReadonlyArray<IntegrationBlockTreeNode>;
}

export interface IntegrationBlockValidationOptions {
  readonly stored: boolean;
}

export interface IntegrationBlockUiService {
  readonly validate: (
    json: unknown,
    options: IntegrationBlockValidationOptions,
  ) => Effect.Effect<IntegrationBlockTree, IntegrationBlockRenderInvalidError>;
  readonly actionRefs: (tree: IntegrationBlockTree) => ReadonlyArray<string>;
  readonly text: (tree: IntegrationBlockTree) => string;
  readonly actionArgsMaxBytes: number;
}

export type IntegrationBlockAudience =
  | { readonly kind: "creator" }
  | { readonly kind: "members"; readonly memberIds: ReadonlyArray<string> }
  | { readonly kind: "roles"; readonly roles: ReadonlyArray<string> };

export interface IntegrationBlockSplitSlot {
  readonly slot: string;
  readonly audience: IntegrationBlockAudience;
  readonly tree: IntegrationBlockTree;
}

export interface IntegrationBlockSplitTree {
  readonly tree: IntegrationBlockTree;
  readonly slots: ReadonlyArray<IntegrationBlockSplitSlot>;
}

export interface IntegrationBlockSlotRender {
  readonly slot: string;
  readonly kind: IntegrationBlockAudienceKind;
  readonly creatorMemberId: string | null;
  readonly memberIds: ReadonlyArray<string>;
  readonly tree: IntegrationBlockTree;
  readonly treeText: string;
}

export interface IntegrationBlockActionRefRow {
  readonly ref: string;
  readonly name: string;
  readonly args: IntegrationBlockJsonObject;
}

export interface PreparedIntegrationBlockRender {
  readonly tree: IntegrationBlockTree;
  readonly treeText: string;
  readonly summary: string;
  readonly slots: ReadonlyArray<IntegrationBlockSlotRender>;
  readonly actionRefs: ReadonlyArray<IntegrationBlockActionRefRow>;
}

export interface IntegrationBlockRendered {
  readonly tree: unknown;
  readonly actions: {
    readonly [ref: string]: { readonly name: string; readonly args?: IntegrationBlockJsonObject };
  };
}

export interface IntegrationBlockManifestInput {
  readonly kind: "choice";
  readonly values: ReadonlyArray<string>;
  readonly multiple?: boolean;
  readonly anonymous?: boolean;
}

export interface IntegrationBlockManifestAction {
  readonly name: string;
  readonly args?: { readonly [key: string]: unknown };
  readonly input?: { readonly [key: string]: unknown };
  readonly hints: { readonly readOnly: boolean; readonly destructive: boolean };
  readonly agent: boolean;
}

export interface IntegrationBlockDefinition {
  readonly type: string;
  readonly title: string;
  readonly insertable: boolean;
  readonly reopenable: boolean;
  readonly props?: { readonly [key: string]: unknown };
  readonly state?: { readonly [key: string]: unknown };
  readonly inputs: { readonly [name: string]: IntegrationBlockManifestInput };
  readonly actions: ReadonlyArray<IntegrationBlockManifestAction>;
  readonly staleAfter?: number;
}

export interface IntegrationBlockInstall {
  readonly id: string;
  readonly appId: string;
  readonly organizationId: string;
  readonly status: string;
  readonly scopes: ReadonlyArray<string>;
  readonly installedByMemberId: string | null;
  readonly app: { readonly archivedAt: Date | null; readonly ownerMemberId: string | null };
}

export type IntegrationBlockOrigin = "insert" | "clone" | "agent";

export interface AgentBlockHost {
  readonly kind: "reply";
  readonly circleId: string;
}

export interface PrepareRenderOptions {
  readonly blockId: string;
  readonly organizationId: string;
  readonly definition: IntegrationBlockDefinition;
  readonly rendered: IntegrationBlockRendered;
  readonly creatorMemberId: Option.Option<string>;
  readonly assetOwnerMemberId: Option.Option<string>;
}

export interface IntegrationBlockAssetRequest {
  readonly blockId: string;
  readonly organizationId: string;
  readonly ownerMemberId: string;
  readonly url: string;
}

export interface IntegrationBlockAssetStoreService {
  readonly store: (request: IntegrationBlockAssetRequest) => Effect.Effect<Option.Option<string>>;
}

export interface IntegrationBlockStoredImage {
  readonly id: string;
  readonly created: boolean;
}

export interface IntegrationBlockImageTransformsService {
  readonly schedule: (fileUploadId: string) => Effect.Effect<void>;
}

export interface IntegrationBlockNotification {
  readonly blockId?: string;
  readonly appId: string;
  readonly installId: string;
  readonly memberId: string;
  readonly text: string;
  readonly link?: string;
}

export interface IntegrationBlockNotifierService {
  readonly send: (
    notifications: ReadonlyArray<IntegrationBlockNotification>,
  ) => Effect.Effect<void>;
}

export interface IntegrationBlockTallyRow {
  readonly input: string;
  readonly value: string;
  readonly count: number;
}
