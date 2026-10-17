import { vi } from "vitest";

const SPLIT_OFFSET = /^GMT([+-])(\d{2}):(\d{2})$/;

const hermesDateParts = (parts: ReadonlyArray<Intl.DateTimeFormatPart>) =>
  parts.flatMap((part): ReadonlyArray<Intl.DateTimeFormatPart> => {
    const offset = part.type === "timeZoneName" ? SPLIT_OFFSET.exec(part.value) : null;
    if (offset === null) return [part];

    return [
      { type: "timeZoneName", value: "GMT" },
      { type: "literal", value: offset[1] ?? "" },
      { type: "second", value: offset[2] ?? "" },
      { type: "literal", value: ":" },
      { type: "fractionalSecond", value: offset[3] ?? "" },
    ];
  });

export const splitZoneOffsetsLikeHermes = () => {
  const { formatToParts } = Intl.DateTimeFormat.prototype;

  vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockImplementation(
    function hermesFormatToParts(this: Intl.DateTimeFormat, date) {
      return hermesDateParts(formatToParts.call(this, date));
    },
  );
};
