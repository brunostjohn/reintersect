import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVATION_TIMEOUT_MS,
  activateWaitingWorker,
  awaitInstallSettled,
  INSTALL_SETTLE_TIMEOUT_MS,
  watchWaitingWorker,
} from "./serviceWorkerWaiting";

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

  supersedeWaiting() {
    const superseded = this.waiting;
    this.waiting = null;
    superseded?.setState("redundant");
  }
}

const asRegistration = (registration: FakeRegistration) =>
  registration as unknown as ServiceWorkerRegistration;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("watchWaitingWorker", () => {
  it("reports a worker that was already waiting before the watch started", () => {
    const registration = new FakeRegistration();
    registration.waiting = new FakeWorker();
    const onChange = vi.fn();

    watchWaitingWorker(asRegistration(registration), onChange);

    expect(onChange).toHaveBeenLastCalledWith(registration.waiting);
  });

  it("reports a worker that installs into the waiting slot", () => {
    const registration = new FakeRegistration();
    const onChange = vi.fn();
    watchWaitingWorker(asRegistration(registration), onChange);

    const worker = registration.startInstall();
    expect(onChange).toHaveBeenLastCalledWith(null);

    registration.finishInstall(worker);
    expect(onChange).toHaveBeenLastCalledWith(worker);
  });

  it("keeps reporting updates found after the first one", () => {
    const registration = new FakeRegistration();
    const onChange = vi.fn();
    watchWaitingWorker(asRegistration(registration), onChange);

    const first = registration.startInstall();
    registration.finishInstall(first);
    registration.supersedeWaiting();
    expect(onChange).toHaveBeenLastCalledWith(null);

    const second = registration.startInstall();
    registration.finishInstall(second);
    expect(onChange).toHaveBeenLastCalledWith(second);
  });

  it("stops reporting after the watch is stopped", () => {
    const registration = new FakeRegistration();
    const onChange = vi.fn();
    const stop = watchWaitingWorker(asRegistration(registration), onChange);

    stop();
    onChange.mockClear();
    const worker = registration.startInstall();
    registration.finishInstall(worker);

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("awaitInstallSettled", () => {
  it("resolves immediately without an installing worker", async () => {
    const registration = new FakeRegistration();

    await expect(awaitInstallSettled(asRegistration(registration))).resolves.toBe("ready");
  });

  it("resolves when the installing worker leaves the installing state", async () => {
    const registration = new FakeRegistration();
    const worker = registration.startInstall();

    const settled = awaitInstallSettled(asRegistration(registration));
    registration.finishInstall(worker);

    await expect(settled).resolves.toBe("ready");
  });

  it("reports a failed install when the installing worker becomes redundant", async () => {
    const registration = new FakeRegistration();
    const worker = registration.startInstall();

    const settled = awaitInstallSettled(asRegistration(registration));
    worker.setState("redundant");

    await expect(settled).resolves.toBe("install-failed");
  });

  it("re-reads a replacement installer before settling", async () => {
    const registration = new FakeRegistration();
    const first = registration.startInstall();
    const settled = awaitInstallSettled(asRegistration(registration));

    const replacement = registration.startInstall();
    first.setState("redundant");
    registration.finishInstall(replacement);

    await expect(settled).resolves.toBe("ready");
  });

  it("defers after the bounded timeout when the install hangs", async () => {
    vi.useFakeTimers();
    const registration = new FakeRegistration();
    registration.startInstall();

    const settled = awaitInstallSettled(asRegistration(registration));
    await vi.advanceTimersByTimeAsync(INSTALL_SETTLE_TIMEOUT_MS);

    await expect(settled).resolves.toBe("installing");
  });
});

describe("activateWaitingWorker", () => {
  it("resolves no-waiting-worker without a waiting worker", async () => {
    const registration = new FakeRegistration();

    await expect(activateWaitingWorker(asRegistration(registration))).resolves.toBe(
      "no-waiting-worker",
    );
  });

  it("posts SKIP_WAITING and resolves when the controller changes", async () => {
    const container = new EventTarget();
    vi.stubGlobal("navigator", { serviceWorker: container });
    const registration = new FakeRegistration();
    const worker = new FakeWorker();
    registration.waiting = worker;

    const activation = activateWaitingWorker(asRegistration(registration));
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });

    container.dispatchEvent(new Event("controllerchange"));
    await expect(activation).resolves.toBe("controller-changed");
  });

  it("resolves activated when the worker activates without a controller change", async () => {
    vi.stubGlobal("navigator", { serviceWorker: new EventTarget() });
    const registration = new FakeRegistration();
    const worker = new FakeWorker();
    registration.waiting = worker;

    const activation = activateWaitingWorker(asRegistration(registration));
    worker.setState("activated");

    await expect(activation).resolves.toBe("activated");
  });

  it("defers when the waiting worker reports an installing replacement", async () => {
    const container = new EventTarget();
    vi.stubGlobal("navigator", { serviceWorker: container });
    const registration = new FakeRegistration();
    const worker = new FakeWorker();
    registration.waiting = worker;

    const activation = activateWaitingWorker(asRegistration(registration));
    const message = new Event("message") as MessageEvent;
    Object.defineProperties(message, {
      data: { value: { type: "UPDATE_DEFERRED" } },
      source: { value: worker },
    });
    container.dispatchEvent(message);

    await expect(activation).resolves.toBe("installing");
  });

  it("resolves timeout when the controller never changes", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { serviceWorker: new EventTarget() });
    const registration = new FakeRegistration();
    registration.waiting = new FakeWorker();

    const activation = activateWaitingWorker(asRegistration(registration));
    await vi.advanceTimersByTimeAsync(ACTIVATION_TIMEOUT_MS);

    await expect(activation).resolves.toBe("timeout");
  });
});
