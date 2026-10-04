import type { HomeCardView } from "$lib/components/chatImport/home/importStage";
import type { ChatImportProvider, ChatImportWizardStep } from "$lib/components/chatImport/types";

export type LatestImportMode = "start" | "continue" | "progress" | "startOver";

export type LatestImportView =
  | { readonly kind: "setup"; readonly step: ChatImportWizardStep }
  | { readonly kind: "cancelled" }
  | { readonly kind: "stage"; readonly view: HomeCardView };

export type ProviderScope = ChatImportProvider | "both";

export interface ImportCountLine {
  readonly id: string;
  readonly label: string;
}

export interface PastImportView {
  readonly id: string;
  readonly provider: ChatImportProvider;
  readonly name: string;
  readonly meta: string;
  readonly status: string;
  readonly messages: string | null;
}

export interface ArchiveCircleLink {
  readonly key: string;
  readonly provider: ChatImportProvider;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
}

export interface JoinLinkView {
  readonly importId: string;
  readonly serverName: string;
  readonly url: string;
  readonly displayUrl: string;
  readonly joinedCount: number;
  readonly disabledAt: number | null;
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
      readonly provider: ChatImportProvider;
      readonly parts: ReadonlyArray<ExportPartView>;
      readonly storedFiles: number;
      readonly storedBytes: number;
      readonly importIds: ReadonlyArray<string>;
      readonly storedImportIds: ReadonlyArray<string>;
      readonly stillReading: boolean;
    };
