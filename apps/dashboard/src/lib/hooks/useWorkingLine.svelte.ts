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
  #line;

  constructor(options: () => WorkingLineOptions) {
    this.#flag = useFeatureFlag(
      () => "agentsWorkingLineRetarded",
      () => ({ fallbackValue: false, inDevValue: true }),
    );

    this.#line = $derived.by(() => {
      if (!this.#flag.flagValue) return DEFAULT_WORKING_LINE;

      return memoizedPick(options());
    });
  }

  get line() {
    return this.#line;
  }
}

export const useWorkingLine = (options: () => WorkingLineOptions) => new WorkingLineStore(options);
