/// <reference types="jest" />
import type { DeviceAuthProgress } from "@reintersect/effect/schema";
import { Option } from "effect";
import { pollDeviceAuth } from "./pollDeviceAuth";

// biome-ignore lint/correctness/noUndeclaredVariables: Jest injects its test runtime global.
const jestRuntime = jest;

describe("pollDeviceAuth", () => {
  beforeEach(() => jestRuntime.useFakeTimers());
  afterEach(() => jestRuntime.useRealTimers());

  it("stops polling when the provider reports expiry", async () => {
    const poll = jestRuntime.fn(async () => ({ _tag: "Expired" as const }));
    const onExpired = jestRuntime.fn();
    const stop = pollDeviceAuth({
      expiresAt: Date.now() + 30_000,
      intervalSeconds: 2,
      poll,
      onAuthorized: jestRuntime.fn(),
      onExpired,
      onFailure: jestRuntime.fn(),
    });

    await jestRuntime.advanceTimersByTimeAsync(2000);
    await jestRuntime.advanceTimersByTimeAsync(10_000);

    expect(poll).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
    stop();
  });

  it("hands the poll failure to the caller and keeps polling", async () => {
    const error = { _tag: "ModelAccountConnectedPersonallyError", memberName: "Mia" };
    const poll = jestRuntime.fn(() => Promise.reject(error));
    const onFailure = jestRuntime.fn();
    const stop = pollDeviceAuth({
      expiresAt: Date.now() + 30_000,
      intervalSeconds: 2,
      poll,
      onAuthorized: jestRuntime.fn(),
      onExpired: jestRuntime.fn(),
      onFailure,
    });

    await jestRuntime.advanceTimersByTimeAsync(4000);

    expect(onFailure).toHaveBeenCalledWith(error);
    expect(poll).toHaveBeenCalledTimes(2);
    stop();
  });

  it("expires locally and ignores a late poll result", async () => {
    const pending = Promise.withResolvers<DeviceAuthProgress>();
    const poll = jestRuntime.fn(() => pending.promise);
    const onAuthorized = jestRuntime.fn();
    const onExpired = jestRuntime.fn();
    pollDeviceAuth({
      expiresAt: Date.now() + 3000,
      intervalSeconds: 2,
      poll,
      onAuthorized,
      onExpired,
      onFailure: jestRuntime.fn(),
    });

    await jestRuntime.advanceTimersByTimeAsync(3000);
    pending.resolve({ _tag: "Authorized", email: Option.none(), outcome: "Added" });
    await Promise.resolve();

    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onAuthorized).not.toHaveBeenCalled();
  });
});
