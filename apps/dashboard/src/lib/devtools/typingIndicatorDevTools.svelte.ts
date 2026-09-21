const CYCLE_INTERVAL_MS = 2500;

export interface TypingIndicatorDevToolsMember {
  id: string;
  name: string;
}

class TypingIndicatorDevTools {
  #cycleStep = $state(0);
  #cycleTimer: ReturnType<typeof setInterval> | undefined;
  #cycling = $state(false);
  #workspaceKey = $state<string | null>(null);
  #workspaceMembers = $state<readonly TypingIndicatorDevToolsMember[]>([]);
  #memberLoadState = $state<"loading" | "error" | "ready">("loading");
  #selectedMemberCount = $state(0);

  get cycling() {
    return this.#cycling;
  }

  set cycling(value: boolean) {
    this.#stopCycle();
    this.#cycling = value && this.#selectedMemberCount > 0;
    this.#cycleStep = 0;

    if (this.#cycling) {
      this.#cycleTimer = setInterval(() => {
        this.#cycleStep = (this.#cycleStep + 1) % (this.#selectedMemberCount * 2);
      }, CYCLE_INTERVAL_MS);
    }
  }

  get workspaceMembers() {
    return this.#workspaceMembers;
  }

  get memberLoadState() {
    return this.#memberLoadState;
  }

  set memberLoadState(value: "loading" | "error" | "ready") {
    this.#memberLoadState = value;
  }

  get forcedMemberIds() {
    return this.#workspaceMembers.slice(0, this.forcedMemberCount).map(({ id }) => id);
  }

  get forcedMemberCount() {
    if (!this.#cycling) return this.#selectedMemberCount;
    return Math.abs(this.#selectedMemberCount - this.#cycleStep);
  }

  get selectedMemberCount() {
    return this.#selectedMemberCount;
  }

  set selectedMemberCount(value: number) {
    const cycling = this.#cycling;
    this.#selectedMemberCount = Math.max(0, Math.min(value, this.#workspaceMembers.length));

    if (this.#selectedMemberCount === 0) {
      this.cycling = false;
      return;
    }

    if (cycling) this.cycling = true;
  }

  setWorkspace(workspaceKey: string | null) {
    if (this.#workspaceKey === workspaceKey) return;

    this.#workspaceKey = workspaceKey;
    this.#workspaceMembers = [];
    this.#memberLoadState = "loading";
    this.#selectedMemberCount = 0;
    this.cycling = false;
  }

  setWorkspaceMembers(workspaceKey: string, members: readonly TypingIndicatorDevToolsMember[]) {
    this.setWorkspace(workspaceKey);
    this.#workspaceMembers = members;
    if (this.#selectedMemberCount > members.length) {
      this.selectedMemberCount = members.length;
    }
  }

  dispose() {
    this.setWorkspace(null);
  }

  #stopCycle() {
    if (this.#cycleTimer) clearInterval(this.#cycleTimer);
    this.#cycleTimer = undefined;
  }
}

export const typingIndicatorDevTools = new TypingIndicatorDevTools();

if (import.meta.hot) {
  import.meta.hot.dispose(() => typingIndicatorDevTools.dispose());
}
