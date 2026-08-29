import type { WorkingLine } from "$lib/components/agents/workingLines";
import { DEFAULT_WORKING_LINE, pickWorkingLine } from "$lib/components/agents/workingLines";
import { WORKING_LINES } from "$lib/components/agents/workingLines/workingLineCatalogue";
import { useFeatureFlag } from "./useFeatureFlag.svelte";

interface WorkingLineOptions {
  messageId: string;
  createdAt?: number;
}

const PICK_MEMO_LIMIT = 2000;
const pickedLines = new Map<string, WorkingLine>();

const memoizedPick = ({ messageId, createdAt }: WorkingLineOptions) => {
  const memoKey = createdAt === undefined ? messageId : `${messageId}:${createdAt}`;
  const cached = pickedLines.get(memoKey);
  if (cached !== undefined) return cached;

  const line = pickWorkingLine({ lines: WORKING_LINES, messageId, createdAt });
  if (pickedLines.size >= PICK_MEMO_LIMIT) pickedLines.clear();
  pickedLines.set(memoKey, line);
  return line;
};

class WorkingLineStore {
  #flag;
  #options;

  constructor(options: () => WorkingLineOptions) {
    this.#options = options;
    this.#flag = useFeatureFlag(
      () => "agentsWorkingLineRetarded",
      () => ({ fallbackValue: false, inDevValue: true }),
    );
  }

  lineFor(chainIndex: number) {
    if (!this.#flag.flagValue) return DEFAULT_WORKING_LINE;

    const { messageId, createdAt } = this.#options();

    return memoizedPick({
      messageId: chainIndex === 0 ? messageId : `${messageId}-${chainIndex}`,
      createdAt,
    });
  }
}

export const useWorkingLine = (options: () => WorkingLineOptions) => new WorkingLineStore(options);
