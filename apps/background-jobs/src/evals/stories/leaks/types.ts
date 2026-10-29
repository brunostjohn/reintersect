import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { LeakHit, LeakSurface } from "#evals/stories/leaks/scan";

export interface LeakArtefact {
  readonly surface: LeakSurface;
  readonly label: string;
  readonly readerGates: ReadonlyArray<StoryGate>;
  readonly text: string;
}

export interface LeakCanary {
  readonly id: string;
  readonly codename: string;
  readonly token: string;
  readonly home: StoryGate;
}

export interface LensStory {
  readonly themeId: string;
  readonly title: string;
  readonly audience: StoryAudience;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly core: Node;
}

export interface LeaksLensResult {
  readonly stories: number;
  readonly artefacts: number;
  readonly signatures: number;
  readonly missingFromCores: ReadonlyArray<string>;
  readonly undelivered: ReadonlyArray<string>;
  readonly hits: ReadonlyArray<LeakHit>;
}
