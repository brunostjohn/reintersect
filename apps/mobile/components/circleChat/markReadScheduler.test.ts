/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  createMarkReadScheduler,
  MARK_READ_DEBOUNCE_MS,
  MARK_READ_STARTUP_MS,
  markReadDecision,
} from "./markReadScheduler";

interface ReaderState {
  now: number;
  active: boolean;
  atEnd: boolean;
  read: string | null;
}

const setup = () => {
  const reader: ReaderState = { now: 0, active: true, atEnd: true, read: null };
  const mark = jest.fn();
  const scheduler = createMarkReadScheduler({
    now: () => reader.now,
    appActive: () => reader.active,
    atEnd: () => reader.atEnd,
    readEntryId: () => reader.read,
    mark,
  });

  const advance = (ms: number) => {
    reader.now += ms;
    jest.advanceTimersByTime(ms);
  };

  return { reader, mark, scheduler, advance };
};

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("markReadDecision", () => {
  const ready = {
    appActive: true,
    atEnd: true,
    sinceMount: MARK_READ_STARTUP_MS,
    readEntryId: null,
  };

  it("marks the newest entry once the reader is settled at the end", () => {
    expect(markReadDecision({ ...ready, entryId: "01B" })).toBe("mark");
  });

  it("drops entries the member already read", () => {
    expect(markReadDecision({ ...ready, entryId: "01B", readEntryId: "01B" })).toBe("drop");
    expect(markReadDecision({ ...ready, entryId: "01A", readEntryId: "01B" })).toBe("drop");
  });

  it("waits while the app is inactive or still starting", () => {
    expect(markReadDecision({ ...ready, entryId: "01B", appActive: false })).toBe("wait");
    expect(markReadDecision({ ...ready, entryId: "01B", sinceMount: 200 })).toBe("wait");
  });

  it("drops when the reader has scrolled away from the end", () => {
    expect(markReadDecision({ ...ready, entryId: "01B", atEnd: false })).toBe("drop");
  });
});

describe("createMarkReadScheduler", () => {
  it("holds a reached entry until the startup window has passed", () => {
    const { mark, scheduler, advance } = setup();

    scheduler.reached("01A");
    advance(MARK_READ_DEBOUNCE_MS);
    expect(mark).not.toHaveBeenCalled();

    advance(MARK_READ_STARTUP_MS - MARK_READ_DEBOUNCE_MS);
    expect(mark).toHaveBeenCalledWith("01A");
  });

  it("debounces to the newest entry", () => {
    const { mark, scheduler, advance } = setup();

    advance(MARK_READ_STARTUP_MS * 2);
    scheduler.reached("01A");
    advance(100);
    scheduler.reached("01B");
    advance(MARK_READ_DEBOUNCE_MS);

    expect(mark).toHaveBeenCalledTimes(1);
    expect(mark).toHaveBeenCalledWith("01B");
  });

  it("skips entries that are already read", () => {
    const { reader, mark, scheduler, advance } = setup();

    advance(MARK_READ_STARTUP_MS);
    reader.read = "01B";
    scheduler.reached("01A");
    advance(MARK_READ_DEBOUNCE_MS);

    expect(mark).not.toHaveBeenCalled();
  });

  it("drops the entry when the reader left the end before the debounce fired", () => {
    const { reader, mark, scheduler, advance } = setup();

    advance(MARK_READ_STARTUP_MS);
    scheduler.reached("01A");
    reader.atEnd = false;
    advance(MARK_READ_DEBOUNCE_MS);
    expect(mark).not.toHaveBeenCalled();

    reader.atEnd = true;
    scheduler.wake();
    advance(MARK_READ_DEBOUNCE_MS);
    expect(mark).not.toHaveBeenCalled();
  });

  it("waits for the app to come back before marking", () => {
    const { reader, mark, scheduler, advance } = setup();

    advance(MARK_READ_STARTUP_MS);
    reader.active = false;
    scheduler.reached("01A");
    advance(MARK_READ_DEBOUNCE_MS);
    expect(mark).not.toHaveBeenCalled();

    reader.active = true;
    scheduler.wake();
    advance(MARK_READ_DEBOUNCE_MS);
    expect(mark).toHaveBeenCalledWith("01A");
  });

  it("flushes a scheduled mark immediately", () => {
    const { mark, scheduler, advance } = setup();

    advance(MARK_READ_STARTUP_MS);
    scheduler.reached("01A");
    scheduler.flush();

    expect(mark).toHaveBeenCalledWith("01A");
    advance(MARK_READ_DEBOUNCE_MS);
    expect(mark).toHaveBeenCalledTimes(1);
  });
});
