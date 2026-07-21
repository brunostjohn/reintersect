const CYCLE_INTERVAL_MS = 2500;

const SIMULATED_MEMBERS = [
  {
    firstName: "Alex",
    fullName: "Alex Morgan",
    id: "dev-typing-alex-morgan",
    image: undefined,
    initials: "AM",
    lastName: "Morgan",
  },
  {
    firstName: "Jordan",
    fullName: "Jordan Lee",
    id: "dev-typing-jordan-lee",
    image: undefined,
    initials: "JL",
    lastName: "Lee",
  },
  {
    firstName: "Sam",
    fullName: "Sam Rivera",
    id: "dev-typing-sam-rivera",
    image: undefined,
    initials: "SR",
    lastName: "Rivera",
  },
  {
    firstName: "Taylor",
    fullName: "Taylor Kim",
    id: "dev-typing-taylor-kim",
    image: undefined,
    initials: "TK",
    lastName: "Kim",
  },
  {
    firstName: "Casey",
    fullName: "Casey Patel",
    id: "dev-typing-casey-patel",
    image: undefined,
    initials: "CP",
    lastName: "Patel",
  },
];

class TypingIndicatorDevTools {
  #cycleStep = $state(0);
  #cycleTimer: ReturnType<typeof setInterval> | undefined;
  #cycling = $state(false);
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

  get forcedMemberCount() {
    if (!this.#cycling) return this.#selectedMemberCount;
    return Math.abs(this.#selectedMemberCount - this.#cycleStep);
  }

  get selectedMemberCount() {
    return this.#selectedMemberCount;
  }

  set selectedMemberCount(value: number) {
    const cycling = this.#cycling;
    this.#selectedMemberCount = Math.max(0, Math.min(value, SIMULATED_MEMBERS.length));

    if (this.#selectedMemberCount === 0) {
      this.cycling = false;
      return;
    }

    if (cycling) this.cycling = true;
  }

  get forcedMembers() {
    return SIMULATED_MEMBERS.slice(0, this.forcedMemberCount);
  }

  dispose() {
    this.#stopCycle();
    this.#cycling = false;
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
