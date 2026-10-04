import type { ChatImportProvider, ChatImportRow } from "$lib/components/chatImport/types";
import type { SourcePickerView } from "./types";
import { Array } from "effect";

interface SourcePickerViewOptions {
  readonly providers: readonly ChatImportProvider[];
  readonly current: ChatImportRow | null | undefined;
  readonly redirecting: boolean;
}

export const sourcePickerView = ({
  providers,
  current,
  redirecting,
}: SourcePickerViewOptions): SourcePickerView => {
  if (redirecting || providers.length === 0 || current === undefined) return { kind: "loading" };

  if (current?.status === "active" && Array.contains(providers, current.provider)) {
    return {
      kind: "continue",
      provider: current.provider,
      workspaceName: current.sourceWorkspaceName,
    };
  }

  return { kind: "choose", providers };
};
