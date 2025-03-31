const createComposerState = () => {
  let open = $state(false);
  let subscribers = $state<((open: boolean) => void)[]>([]);

  return {
    set open(value: boolean) {
      open = value;
      subscribers.forEach((callback) => callback(open));
    },
    get open() {
      return open;
    },
    subscribe(callback: (open: boolean) => void) {
      subscribers.push(callback);
    },
    unsubscribe(callback: (open: boolean) => void) {
      subscribers = subscribers.filter((cb) => cb !== callback);
    },
  };
};

export const composerState = createComposerState();
