import type { ProjectName } from "./types";
import { isReservedAppName, isReservedAppSlug } from "@reintersect/api/apps";
import { Array, Either, pipe, String } from "effect";
import { CreateNameInvalidError } from "./errors";

export const DEFAULT_PROJECT_NAME = "my-reintersect-app";

const PACKAGE_NAME = /^[a-z0-9][a-z0-9._-]*$/u;

const PACKAGE_NAME_MAX_LENGTH = 214;

const SLUG_MIN_LENGTH = 3;

const SLUG_MAX_LENGTH = 32;

const slugOf = (packageName: string) =>
  packageName
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/u, "");

const titleOf = (packageName: string) =>
  pipe(
    packageName.split(/[-._]+/u),
    Array.filter(String.isNonEmpty),
    Array.map(String.capitalize),
    Array.join(" "),
  );

const invalid = (projectName: string, reason: string) =>
  Either.left(new CreateNameInvalidError({ projectName, reason }));

export const projectNameOf = (input: string) => {
  const packageName = input.trim().toLowerCase().replace(/\s+/gu, "-");
  const slug = slugOf(packageName);
  const title = titleOf(packageName);

  if (packageName === "") return invalid(input, "Type a name for your app.");
  if (packageName.length > PACKAGE_NAME_MAX_LENGTH) {
    return invalid(input, `Keep the name under ${PACKAGE_NAME_MAX_LENGTH} characters.`);
  }
  if (!PACKAGE_NAME.test(packageName)) {
    return invalid(
      input,
      "Use lowercase letters, digits, dashes, dots or underscores, starting with a letter or digit.",
    );
  }
  if (slug.length < SLUG_MIN_LENGTH) {
    return invalid(input, `Use at least ${SLUG_MIN_LENGTH} letters or digits.`);
  }
  if (isReservedAppSlug(slug) || isReservedAppName(title)) {
    return invalid(input, "Reintersect keeps this name for itself. Pick another one.");
  }
  return Either.right<ProjectName>({ packageName, slug, title });
};
