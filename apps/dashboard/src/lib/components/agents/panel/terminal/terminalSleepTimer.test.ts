import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TerminalSleepTimer } from "./terminalSleepTimer";

const DELAY_MS = 5 * 60 * 1000;

const setup = () => {
  const onSleep = vi.fn<() => void>();
  const onWake = vi.fn<() => void>();
  const timer = new TerminalSleepTimer({ delayMs: DELAY_MS, onSleep, onWake });

  return { timer, onSleep, onWake };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TerminalSleepTimer", () => {
  it("sleeps once the terminal has been disengaged for the whole delay", () => {
    const { timer, onSleep, onWake } = setup();

    timer.update(false);
    vi.advanceTimersByTime(DELAY_MS - 1);
    expect(onSleep).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onSleep).toHaveBeenCalledTimes(1);
    expect(onWake).not.toHaveBeenCalled();
  });

  it("cancels the countdown when the terminal is engaged again in time", () => {
    const { timer, onSleep, onWake } = setup();

    timer.update(false);
    vi.advanceTimersByTime(DELAY_MS - 1);
    timer.update(true);
    vi.advanceTimersByTime(DELAY_MS);

    expect(onSleep).not.toHaveBeenCalled();
    expect(onWake).not.toHaveBeenCalled();
  });

  it("keeps the first countdown when disengaged repeatedly", () => {
    const { timer, onSleep } = setup();

    timer.update(false);
    vi.advanceTimersByTime(DELAY_MS / 2);
    timer.update(false);
    vi.advanceTimersByTime(DELAY_MS / 2);

    expect(onSleep).toHaveBeenCalledTimes(1);
  });

  it("wakes once when engaged after sleeping", () => {
    const { timer, onSleep, onWake } = setup();

    timer.update(false);
    vi.advanceTimersByTime(DELAY_MS);
    timer.update(false);
    vi.advanceTimersByTime(DELAY_MS);
    timer.update(true);
    timer.update(true);

    expect(onSleep).toHaveBeenCalledTimes(1);
    expect(onWake).toHaveBeenCalledTimes(1);
  });

  it("drops a pending countdown on dispose", () => {
    const { timer, onSleep } = setup();

    timer.update(false);
    timer.dispose();
    vi.advanceTimersByTime(DELAY_MS);

    expect(onSleep).not.toHaveBeenCalled();
  });
});
