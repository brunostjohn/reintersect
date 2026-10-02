import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ModelProviderSchema } from "@reintersect/effect/schema";

export type ModelProvider = (typeof ModelProviderSchema)["Type"];

export type HarnessKind = Exclude<ConversationType, "reintersect">;

export interface ModelMenuLeaf {
  readonly kind: "model";
  readonly key: string;
  readonly label: string;
  readonly model: ModelDetails;
}

interface ModelMenuBranchBase {
  readonly key: string;
  readonly label: string;
  readonly children: readonly ModelMenuNode[];
}

export interface ModelMenuProviderBranch extends ModelMenuBranchBase {
  readonly kind: "provider";
  readonly provider: ModelProvider;
}

export interface ModelMenuFamilyBranch extends ModelMenuBranchBase {
  readonly kind: "family";
  readonly provider: ModelProvider;
}

export interface ModelMenuFixturesBranch extends ModelMenuBranchBase {
  readonly kind: "fixtures";
}

export type ModelMenuBranch =
  | ModelMenuProviderBranch
  | ModelMenuFamilyBranch
  | ModelMenuFixturesBranch;

export type ModelMenuNode = ModelMenuLeaf | ModelMenuBranch;

export type ModelMenuStatus = "loading" | "error" | "empty" | "ready";
