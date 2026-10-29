import { Option, Schema } from "effect";

export const SUMMARY_HEIGHT_KEY = "stories:brief-height:v1";

const decodeHeight = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.finite(), Schema.nonNegative()),
);

export const rememberedSummaryHeight = () => {
  try {
    return decodeHeight(localStorage.getItem(SUMMARY_HEIGHT_KEY));
  } catch {
    return Option.none();
  }
};

export const rememberSummaryHeight = (height: number) => {
  try {
    localStorage.setItem(SUMMARY_HEIGHT_KEY, String(Math.round(height)));

    return true;
  } catch {
    return false;
  }
};
