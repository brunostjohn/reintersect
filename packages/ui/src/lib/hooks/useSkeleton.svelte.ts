class SkeletonManager {
  private state = $state<Record<string, boolean>>({ default: true });
  private timeouts: { [key: string]: ReturnType<typeof setTimeout> } = {};

  setSkeleton(group: string, duration: number) {
    if (this.timeouts[group]) {
      clearTimeout(this.timeouts[group]);
    }

    this.state[group] = false;

    this.timeouts[group] = setTimeout(() => {
      this.state[group] = true;
      delete this.timeouts[group];
    }, duration);
  }

  clearSkeleton(group: string) {
    if (this.timeouts[group]) {
      clearTimeout(this.timeouts[group]);
      delete this.timeouts[group];
    }

    this.state[group] = true;
  }

  isAllowed(group: string) {
    return this.state[group] || false;
  }
}

const skeletonManager = new SkeletonManager();

export function useSkeletonManager() {
  return skeletonManager;
}

type SkeletonOptions = {
  group?: string;
};

class SkeletonStore {
  #getOptions = $state<(() => SkeletonOptions) | null>(null);
  group = $derived(this.#getOptions?.().group || "default");

  showSkeleton = $derived(skeletonManager.isAllowed(this.group));

  constructor(options?: () => SkeletonOptions) {
    this.#getOptions = options ?? null;
  }
}

export function useSkeleton(options?: () => SkeletonOptions) {
  return new SkeletonStore(options);
}
