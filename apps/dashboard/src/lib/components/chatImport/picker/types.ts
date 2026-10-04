import type { ChatImportProvider } from "$lib/components/chatImport/types";

export type SourcePickerView =
  | { readonly kind: "loading" }
  | { readonly kind: "choose"; readonly providers: readonly ChatImportProvider[] }
  | {
      readonly kind: "continue";
      readonly provider: ChatImportProvider;
      readonly workspaceName: string | null;
    };

export type SourcePickerHrefs = Readonly<Record<ChatImportProvider, string>>;
