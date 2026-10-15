import { Predicate } from "effect";

export const isKlipyRequest = (url: unknown) =>
  Predicate.isString(url) && url.startsWith("https://api.klipy.com/");
