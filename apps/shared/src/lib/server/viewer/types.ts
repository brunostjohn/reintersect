import type { Effect, Option } from "effect";

export interface SharedViewer {
  readonly userId: string;
  readonly workspaceId: Option.Option<string>;
}

export type SharedViewerLookup = Effect.Effect<Option.Option<SharedViewer>>;
