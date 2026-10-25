/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { formatElapsed, offRecordLine, presenceLine } from "./stageText";

const person = (name: string) => ({ id: name, memberId: name, name });

it("formats elapsed call time and only shows hours once they exist", () => {
  expect(formatElapsed(-500)).toBe("0:00");
  expect(formatElapsed(65_000)).toBe("1:05");
  expect(formatElapsed(3_725_000)).toBe("1:02:05");
});

it("names who is already in the call by first name", () => {
  expect(presenceLine([])).toBe(m.calls_doorway_nobody_in());
  expect(presenceLine([person("Ada Lovelace")])).toBe(m.calls_doorway_one_in({ name: "Ada" }));
  expect(presenceLine([person("Ada Lovelace"), person("Grace Hopper")])).toBe(
    m.calls_doorway_two_in({ first: "Ada", second: "Grace" }),
  );
  expect(presenceLine([person("Ada"), person("Grace"), person("Linus")])).toBe(
    m.calls_doorway_first_and_others_in({ first: "Ada", count: 2 }),
  );
});

it("attributes off the record to whoever started it", () => {
  const names = new Map([["grace", "Grace Hopper"]]);
  const line = (byMemberId: string | null) =>
    offRecordLine({ offRecord: { byMemberId }, selfMemberId: "ada", names });

  expect(offRecordLine({ offRecord: null, selfMemberId: "ada", names })).toBeNull();
  expect(line("ada")).toBe(m.calls_stage_off_record_notice_you({ noun: "call" }));
  expect(line("grace")).toBe(
    m.calls_stage_off_record_notice_by({ name: "Grace Hopper", noun: "call" }),
  );
  expect(line("someone-else")).toBe(m.calls_stage_off_record_notice({ noun: "call" }));
  expect(line(null)).toBe(m.calls_stage_off_record_notice({ noun: "call" }));
});
