class DevToolsStore {
  #open = $state(false);

  constructor() {}

  get open() {
    return this.#open;
  }

  set open(value: boolean) {
    this.#open = value;
  }
}

export const devToolsStore = new DevToolsStore();
