import type { ErrorCopy } from "./types";

export const MISSING_COPY: ErrorCopy = {
  headline: "These paths didn't cross.",
  paragraph:
    "There's nothing here. The link you followed is probably out of date, or the address has a typo.",
};

export const FAILED_COPY: ErrorCopy = {
  headline: "This page didn't load.",
  paragraph: "Reloading usually fixes it. If it keeps happening, email hello@reintersect.com.",
};
