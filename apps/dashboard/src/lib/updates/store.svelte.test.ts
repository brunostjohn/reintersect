import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVATION_TIMEOUT_MS, INSTALL_SETTLE_TIMEOUT_MS } from "./serviceWorkerWaiting";
import { AppUpdateStore } from "./store.svelte";

const updateAnalyticsMock = vi.hoisted(() => ({
  captureCompletedUpdate: vi.fn(),
  rememberPendingUpdate: vi.fn(),
}));

vi.mock("./updateAnalytics", () => updateAnalyticsMock);

const appState = vi.hoisted(() => ({
  kitUpdated: false,
  navigatingTo: null as object | null,
}));

vi.mock("$app/state", () => ({
  updated: {
    get current() {
      return appState.kitUpdated;
    },
  },
  navigating: {
    get to() {
      return appState.navigatingTo;
    },
  },
}));

const navigateMock = vi.hoisted(() => ({ hardNavigate: vi.fn() }));

vi.mock("./navigate", () => navigateMock);

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = "installing";
  postMessage = vi.fn();

  setState(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
  update = vi.fn(async () => {});

  startInstall() {
    const worker = new FakeWorker();
    this.installing = worker;
    this.dispatchEvent(new Event("updatefound"));
    return worker;
  }

  finishInstall(worker: FakeWorker) {
    this.installing = null;
    this.waiting = worker;
    worker.setState("installed");
  }
}

const asRegistration = (registration: FakeRegistration) =>
  registration as unknown as ServiceWorkerRegistration;

interface ContainerOptions {
  controlled?: boolean;
}

const installServiceWorkerContainer = ({ controlled = true }: ContainerOptions = {}) => {
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? {} : null,
  });

  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: container });
  return container;
};

const createStore = () => {
  const state = { store: undefined as AppUpdateStore | undefined };
  const dispose = $effect.root(() => {
    state.store = new AppUpdateStore();
  });

  flushSync();
  const { store } = state;
  if (!store) throw new Error("store never built");

  return {
    store,
    cleanup: () => {
      store.dispose();
      dispose();
    },
  };
};

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  appState.kitUpdated = false;
  appState.navigatingTo = null;
  updateAnalyticsMock.captureCompletedUpdate.mockClear();
  updateAnalyticsMock.rememberPendingUpdate.mockClear();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(document, "visibilityState");
  vi.useRealTimers();
});

describe("AppUpdateStore signals", () => {
  it("derives readiness from a waiting service worker", () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    store.adoptRegistration(asRegistration(registration));

    expect(store.updateReady).toBe(false);

    registration.waiting = new FakeWorker();
    registration.dispatchEvent(new Event("updatefound"));
    flushSync();

    expect(store.updateReady).toBe(true);
    expect(store.updateAvailable).toBe(true);
    expect(store.severity).toBe("soft");
    cleanup();
  });

  it("treats a version bump as ready only when the page is uncontrolled", () => {
    installServiceWorkerContainer({ controlled: true });
    appState.kitUpdated = true;
    const controlled = createStore();
    expect(controlled.store.updateReady).toBe(false);
    controlled.cleanup();

    installServiceWorkerContainer({ controlled: false });
    const uncontrolled = createStore();
    expect(uncontrolled.store.updateReady).toBe(true);
    uncontrolled.cleanup();
  });

  it("escalates zero reasons to blocking and never downgrades them", () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();

    store.zeroUpdateNeeded({ type: "SchemaVersionNotSupported" } as never);
    expect(store.severity).toBe("blocking");
    expect(store.updateAvailable).toBe(true);
    expect(store.updateReady).toBe(false);

    store.zeroUpdateNeeded({ type: "NewClientGroup" } as never);
    expect(store.severity).toBe("blocking");
    cleanup();
  });

  it("keeps NewClientGroup soft", () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();

    store.zeroUpdateNeeded({ type: "NewClientGroup" } as never);

    expect(store.severity).toBe("soft");
    expect(store.updateAvailable).toBe(true);
    cleanup();
  });
});

describe("AppUpdateStore applyUpdate", () => {
  beforeEach(() => {
    navigateMock.hardNavigate.mockClear();
  });

  it("activates the waiting worker and navigates to the target on controllerchange", async () => {
    const container = installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    registration.waiting = waiting;
    store.adoptRegistration(asRegistration(registration));

    const applied = store.applyUpdate("navigation", "https://app.test/circles/general");
    await vi.waitFor(() =>
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" }),
    );

    container.dispatchEvent(new Event("controllerchange"));
    await applied;

    expect(navigateMock.hardNavigate).toHaveBeenCalledExactlyOnceWith(
      "https://app.test/circles/general",
    );
    expect(registration.update).not.toHaveBeenCalled();
    cleanup();
  });

  it("navigates an uncontrolled page once the waiting worker activates", async () => {
    installServiceWorkerContainer({ controlled: false });
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    registration.waiting = waiting;
    store.adoptRegistration(asRegistration(registration));

    const applied = store.applyUpdate("click", "https://app.test/circles/general");
    await vi.waitFor(() =>
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" }),
    );

    waiting.setState("activated");
    await applied;

    expect(navigateMock.hardNavigate).toHaveBeenCalledExactlyOnceWith(
      "https://app.test/circles/general",
    );
    expect(store.problem).toBeNull();
    cleanup();
  });

  it("falls back to a plain navigation when no worker is waiting", async () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    store.adoptRegistration(asRegistration(registration));

    await store.applyUpdate("click");

    expect(navigateMock.hardNavigate).toHaveBeenCalledExactlyOnceWith(location.href);
    expect(updateAnalyticsMock.rememberPendingUpdate).toHaveBeenCalledOnce();
    cleanup();
  });

  it("defers when a waiting worker is followed by an installing worker", async () => {
    vi.useFakeTimers();
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    const installing = new FakeWorker();
    registration.waiting = waiting;
    registration.installing = installing;
    store.adoptRegistration(asRegistration(registration));

    const applied = store.applyUpdate("navigation", "https://app.test/circles/general");
    await vi.advanceTimersByTimeAsync(INSTALL_SETTLE_TIMEOUT_MS);
    await applied;

    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(navigateMock.hardNavigate).not.toHaveBeenCalled();
    expect(updateAnalyticsMock.rememberPendingUpdate).not.toHaveBeenCalled();
    expect(store.problem).toBe("installing");
    cleanup();
  });

  it("reports a failed install without activating the old waiting worker", async () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    const installing = new FakeWorker();
    registration.waiting = waiting;
    registration.installing = installing;
    store.adoptRegistration(asRegistration(registration));

    const applied = store.applyUpdate("navigation", "https://app.test/circles/general");
    installing.setState("redundant");
    await applied;

    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(navigateMock.hardNavigate).not.toHaveBeenCalled();
    expect(updateAnalyticsMock.rememberPendingUpdate).not.toHaveBeenCalled();
    expect(store.problem).toBe("install-failed");
    cleanup();
  });

  it("stays on the current page after an activation timeout and permits retry", async () => {
    vi.useFakeTimers();
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    registration.waiting = new FakeWorker();
    store.adoptRegistration(asRegistration(registration));

    const applied = store.applyUpdate("navigation", "https://app.test/circles/general");
    await vi.advanceTimersByTimeAsync(ACTIVATION_TIMEOUT_MS);
    await applied;

    expect(navigateMock.hardNavigate).not.toHaveBeenCalled();
    expect(updateAnalyticsMock.rememberPendingUpdate).not.toHaveBeenCalled();
    expect(store.problem).toBe("timeout");
    registration.waiting = null;
    await store.applyUpdate("click");
    expect(navigateMock.hardNavigate).toHaveBeenCalledExactlyOnceWith(
      "https://app.test/circles/general",
    );
    expect(updateAnalyticsMock.rememberPendingUpdate).toHaveBeenCalledOnce();
    cleanup();
  });

  it("suppresses update checks while an update is applying", async () => {
    const container = installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    registration.waiting = new FakeWorker();
    store.adoptRegistration(asRegistration(registration));

    const applied = store.applyUpdate("navigation", "https://app.test/circles/general");
    await vi.waitFor(() =>
      expect(registration.waiting?.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" }),
    );

    appState.kitUpdated = true;
    flushSync();

    expect(registration.update).not.toHaveBeenCalled();
    container.dispatchEvent(new Event("controllerchange"));
    await applied;
    cleanup();
  });

  it("ignores re-entrant apply calls", async () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();

    await Promise.all([store.applyUpdate("click"), store.applyUpdate("navigation", "elsewhere")]);

    expect(navigateMock.hardNavigate).toHaveBeenCalledExactlyOnceWith(location.href);
    cleanup();
  });
});

describe("AppUpdateStore controllerchange safety net", () => {
  beforeEach(() => {
    navigateMock.hardNavigate.mockClear();
  });

  it("reloads a controlled tab when another tab activates the new worker", () => {
    const container = installServiceWorkerContainer({ controlled: true });
    const { cleanup } = createStore();

    container.dispatchEvent(new Event("controllerchange"));

    expect(navigateMock.hardNavigate).toHaveBeenCalledExactlyOnceWith(location.href);
    cleanup();
  });

  it("does not reload on the first controller of an uncontrolled tab", () => {
    const container = installServiceWorkerContainer({ controlled: false });
    const { cleanup } = createStore();

    container.dispatchEvent(new Event("controllerchange"));
    expect(navigateMock.hardNavigate).not.toHaveBeenCalled();

    container.dispatchEvent(new Event("controllerchange"));
    expect(navigateMock.hardNavigate).toHaveBeenCalledOnce();
    cleanup();
  });
});

describe("AppUpdateStore hidden-tab auto-apply", () => {
  beforeEach(() => {
    navigateMock.hardNavigate.mockClear();
  });

  it("does not activate from an outgoing document and resumes after page restoration", async () => {
    vi.useFakeTimers();
    const container = installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    registration.waiting = waiting;
    store.adoptRegistration(asRegistration(registration));
    flushSync();

    window.dispatchEvent(new Event("pagehide"));
    setVisibility("hidden");
    flushSync();
    await vi.advanceTimersByTimeAsync(0);

    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(navigateMock.hardNavigate).not.toHaveBeenCalled();

    setVisibility("visible");
    window.dispatchEvent(new Event("pageshow"));
    flushSync();
    setVisibility("hidden");
    flushSync();
    await vi.advanceTimersByTimeAsync(0);

    expect(waiting.postMessage).toHaveBeenCalledExactlyOnceWith({ type: "SKIP_WAITING" });
    container.dispatchEvent(new Event("controllerchange"));
    cleanup();
  });

  it("applies a ready update as soon as the tab is hidden", async () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    const waiting = new FakeWorker();
    registration.waiting = waiting;
    store.adoptRegistration(asRegistration(registration));
    flushSync();

    setVisibility("hidden");
    flushSync();

    await vi.waitFor(() =>
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" }),
    );
    cleanup();
  });

  it("never auto-applies while the tab is visible", () => {
    installServiceWorkerContainer();
    const { store, cleanup } = createStore();
    const registration = new FakeRegistration();
    registration.waiting = new FakeWorker();
    store.adoptRegistration(asRegistration(registration));
    flushSync();

    expect(navigateMock.hardNavigate).not.toHaveBeenCalled();
    cleanup();
  });
});
