import type { ChatEntry } from "$lib/components/replica/types";
import type { ChatHistory } from "$lib/components/scenes/decision/types";

export interface RemembersState {
  history: ChatHistory;
  moment: readonly ChatEntry[];
}
