const createComposerState = () => {
  let open = $state(false);
  let subscribers = $state<((open: boolean) => void)[]>([]);
  let hasUserFuckedWithComposer = $state(false);
  let resetOnNextOpen = $state(false);
  return {
    set open(value: boolean) {
      open = value;
      subscribers.forEach((callback) => void callback(open));
    },
    get open() {
      return open;
    },
    get hasUserFuckedWithComposer() {
      return hasUserFuckedWithComposer;
    },
    set hasUserFuckedWithComposer(value: boolean) {
      hasUserFuckedWithComposer = value;
    },
    subscribe(callback: (open: boolean) => void) {
      subscribers.push(callback);
    },
    unsubscribe(callback: (open: boolean) => void) {
      subscribers = subscribers.filter((cb) => cb !== callback);
    },
    get resetOnNextOpen() {
      return resetOnNextOpen;
    },
    set resetOnNextOpen(value: boolean) {
      resetOnNextOpen = value;
    },
  };
};

export const composerState = createComposerState();

const createComposerTeam = () => {
  let team = $state<string | null>(null);

  return {
    set team(value: string | null) {
      team = value;
    },

    get team() {
      return team;
    },
  };
};

export const composerTeam = createComposerTeam();
