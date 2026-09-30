import type { RecapCall, RecapPerson } from "@reintersect/recap-svelte";
import type { useZero } from "$lib/components/zero";
import { m } from "@reintersect/copy/messages";
import { getCallRecapChatPageQuery, getCallRecapTranscriptPageQuery } from "@reintersect/zero";
import { Array } from "effect";
import { toast } from "svelte-sonner";
import { writePendingUrlToClipboard } from "$lib/components/ui/settings/parts/circle/apps/appStreamClipboard";
import { recapMarkdown } from "./recapMarkdown";
import { recapChatMessage } from "./recapRows";

const EXPORT_ROW_LIMIT = 10_000;

export interface RecapExportOptions {
  readonly zero: ReturnType<typeof useZero>["current"];
  readonly callId: string;
  readonly teamId: string;
  readonly transcriptVersion: number;
  readonly people: ReadonlyMap<string, RecapPerson>;
}

const exportTranscript = async ({
  zero,
  callId,
  teamId,
  transcriptVersion,
  people,
}: RecapExportOptions) => {
  if (zero === null) return undefined;

  const [segments, chat] = await Promise.all([
    zero.run(
      getCallRecapTranscriptPageQuery({
        callId,
        teamId,
        transcriptVersion,
        dir: "forward",
        limit: EXPORT_ROW_LIMIT,
        start: null,
      }),
      { type: "complete" },
    ),
    zero.run(
      getCallRecapChatPageQuery({
        callId,
        teamId,
        dir: "forward",
        limit: EXPORT_ROW_LIMIT,
        start: null,
      }),
      { type: "complete" },
    ),
  ]);

  return { segments, chat: Array.map(chat, (row) => recapChatMessage(row, people)) };
};

export const copyRecapMarkdown = (call: RecapCall, options: RecapExportOptions) => {
  const markdown = exportTranscript(options).then((transcript) =>
    recapMarkdown({ call, transcript }),
  );

  void writePendingUrlToClipboard(markdown).then(
    () => toast.success(m.calls_recap_recap_copied()),
    () => toast.error(m.calls_recap_copy_failed()),
  );
};
