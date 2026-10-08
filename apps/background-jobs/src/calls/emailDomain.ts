import { isPublicEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Array, Option, pipe, String } from "effect";

export const companyEmailDomain = (email: string) =>
  pipe(
    email,
    String.trim,
    String.toLowerCase,
    String.split("@"),
    Option.liftPredicate((parts) => parts.length === 2),
    Option.map(Array.lastNonEmpty),
    Option.filter((domain) => String.includes(".")(domain) && !isPublicEmailDomain(domain)),
  );
