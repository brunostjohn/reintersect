import type { HomeCardView } from "$lib/components/slackImport/home/importStage";
import type { SlackWizardStep } from "$lib/components/slackImport/types";

export type LatestImportMode = "start" | "continue" | "progress" | "startOver";

export type LatestImportView =
  | { readonly kind: "setup"; readonly step: SlackWizardStep }
  | { readonly kind: "cancelled" }
  | { readonly kind: "stage"; readonly view: HomeCardView };

export interface ImportCountLine {
  readonly id: string;
  readonly label: string;
}

export interface PastImportView {
  readonly id: string;
  readonly name: string;
  readonly meta: string;
  readonly status: string;
  readonly messages: string | null;
}

export interface ArchiveCircleLink {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
}

export interface ExportPartView {
  readonly id: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly uploadedAt: number;
  readonly deletedAt: number | null;
  readonly failed: boolean;
}

export type ExportSummary =
  | { readonly kind: "none" }
  | {
      readonly kind: "uploaded";
      readonly parts: ReadonlyArray<ExportPartView>;
      readonly storedFiles: number;
      readonly storedBytes: number;
      readonly storedImportIds: ReadonlyArray<string>;
      readonly stillReading: boolean;
    };
