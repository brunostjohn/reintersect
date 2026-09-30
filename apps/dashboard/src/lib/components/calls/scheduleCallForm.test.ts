import { CalendarDate } from "@internationalized/date";
import { describe, expect, it } from "vitest";
import {
  CALL_TIME_SLOTS,
  formatTimeSlot,
  nextQuarterHour,
  normalizeCallTitle,
  scheduledStartFields,
  scheduledStartMs,
  validateScheduleCall,
} from "./scheduleCallForm";

const NEW_YORK = "America/New_York";

describe("scheduledStartFields", () => {
  it("reads a stored start back as the wall-clock date and time it was picked from", () => {
    const startMs = Date.UTC(2026, 8, 24, 19, 5);
    const fields = scheduledStartFields(startMs, NEW_YORK);

    expect(fields.date.toString()).toBe("2026-09-24");
    expect(fields.time).toBe("15:05");
    expect(scheduledStartMs({ ...fields, timeZone: NEW_YORK })).toBe(startMs);
  });
});

describe("scheduledStartMs", () => {
  it("combines a wall-clock date and time in the viewer's zone", () => {
    expect(
      scheduledStartMs({ date: new CalendarDate(2026, 9, 24), time: "15:00", timeZone: NEW_YORK }),
    ).toBe(Date.UTC(2026, 8, 24, 19, 0));
  });

  it("keeps the wall clock across the spring-forward day", () => {
    const date = new CalendarDate(2026, 3, 8);

    expect(scheduledStartMs({ date, time: "01:00", timeZone: NEW_YORK })).toBe(
      Date.UTC(2026, 2, 8, 6, 0),
    );
    expect(scheduledStartMs({ date, time: "03:00", timeZone: NEW_YORK })).toBe(
      Date.UTC(2026, 2, 8, 7, 0),
    );
    expect(scheduledStartMs({ date, time: "02:30", timeZone: NEW_YORK })).toBe(
      Date.UTC(2026, 2, 8, 7, 30),
    );
  });

  it("picks the earlier instant on the fall-back day", () => {
    expect(
      scheduledStartMs({ date: new CalendarDate(2026, 11, 1), time: "01:30", timeZone: NEW_YORK }),
    ).toBe(Date.UTC(2026, 10, 1, 5, 30));
  });
});

describe("validateScheduleCall", () => {
  const nowMs = Date.UTC(2026, 8, 24, 19, 0);
  const draft = {
    date: new CalendarDate(2026, 9, 24),
    time: "16:00",
    timeZone: NEW_YORK,
    inviteEmailCount: 0,
    nowMs,
  };

  it("accepts a future start", () => {
    expect(validateScheduleCall(draft)).toBeUndefined();
  });

  it("rejects a start that has passed or is missing", () => {
    expect(validateScheduleCall({ ...draft, time: "15:00" })).toBe("past_time");
    expect(validateScheduleCall({ ...draft, time: "14:45" })).toBe("past_time");
    expect(validateScheduleCall({ ...draft, time: undefined })).toBe("missing_time");
    expect(validateScheduleCall({ ...draft, date: undefined })).toBe("missing_time");
  });

  it("caps email invitations", () => {
    expect(validateScheduleCall({ ...draft, inviteEmailCount: 51 })).toBe("too_many_emails");
  });
});

describe("time slots", () => {
  it("steps every fifteen minutes through the day", () => {
    expect(CALL_TIME_SLOTS).toHaveLength(96);
    expect(CALL_TIME_SLOTS.at(0)).toBe("00:00");
    expect(CALL_TIME_SLOTS.at(-1)).toBe("23:45");
    expect(formatTimeSlot("15:30", "en-US")).toBe("3:30 PM");
  });

  it("defaults to the next quarter hour, rolling over midnight", () => {
    expect(nextQuarterHour(Date.UTC(2026, 8, 24, 19, 7), NEW_YORK)).toEqual({
      date: new CalendarDate(2026, 9, 24),
      time: "15:15",
    });
    expect(nextQuarterHour(Date.UTC(2026, 8, 24, 19, 15), NEW_YORK).time).toBe("15:30");
    expect(nextQuarterHour(Date.UTC(2026, 8, 25, 3, 50), NEW_YORK)).toEqual({
      date: new CalendarDate(2026, 9, 25),
      time: "00:00",
    });
  });
});

describe("normalizeCallTitle", () => {
  it("trims, caps at 120 characters and treats empty as no title", () => {
    expect(normalizeCallTitle("  Pricing review  ")).toBe("Pricing review");
    expect(normalizeCallTitle("   ")).toBeUndefined();
    expect(normalizeCallTitle("a".repeat(130))).toHaveLength(120);
  });
});
