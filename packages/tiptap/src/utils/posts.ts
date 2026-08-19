import type { JSONContent } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Effect } from "effect";
import removeMarkdown from "remove-markdown";
import slugifyLib from "slugify";
import {
  AssertPostIdValidError,
  ConvertToTextError,
  SlugifyError,
} from "#errors/markdownConvert.ts";
import { htmlToPlainText } from "#isomorphic/index.ts";
import { getServerExtensions } from "#server/index.ts";

const titleHtml = (title: JSONContent) =>
  generateHTML(title, getServerExtensions({ type: "title" }));

const titleTextConsistentWithBrowser = Effect.fn("titleTextConsistentWithBrowser")(function* (
  title: JSONContent,
) {
  return yield* Effect.try({
    try: () => removeMarkdown(htmlToPlainText(titleHtml(title))),
    catch: (e) =>
      new ConvertToTextError({ message: "Failed to convert to text", originalError: e }),
  });
});

export const slugify = Effect.fn("slugify")(function* (
  text: string,
  options?: Parameters<typeof slugifyLib>[1],
) {
  return yield* Effect.try(() => slugifyLib(text, options)).pipe(
    Effect.mapError((e) => new SlugifyError({ message: "Failed to slugify", originalError: e })),
  );
});

export const slugifyPostTitle = Effect.fn("slugifyPostTitle")(function* (
  title: JSONContent,
  options?: Exclude<Parameters<typeof slugifyLib>[1], string>,
) {
  const text = yield* titleTextConsistentWithBrowser(title);

  return yield* slugify(text, {
    lower: true,
    strict: true,
    trim: true,
    ...(options ?? {}),
  });
});

// Pre-entity-decoding slug derivation kept only so post ids minted by stale clients (bundled
// desktop builds) still validate. Delete once those clients have rolled out.
export const slugifyPostTitleLegacy = Effect.fn("slugifyPostTitleLegacy")(function* (
  title: JSONContent,
  options?: Exclude<Parameters<typeof slugifyLib>[1], string>,
) {
  const text = yield* Effect.try({
    try: () => removeMarkdown(titleHtml(title).replace(/<[^>]+>/g, "")),
    catch: (e) =>
      new ConvertToTextError({ message: "Failed to convert to text", originalError: e }),
  });

  return yield* slugify(text, {
    lower: true,
    strict: true,
    trim: true,
    ...(options ?? {}),
  });
});

export const assertPostIdValid = Effect.fn("assertPostIdValid")(function* (
  id: string,
  postTitle: string,
) {
  const isPostIdLengthValid = id.length - 9 === postTitle.length;
  const postIdLastEight = id.slice(-8);
  const isValidLastEight = postIdLastEight.match(/^[a-zA-Z0-9]+$/);

  if (!(isPostIdLengthValid && isValidLastEight)) {
    return yield* new AssertPostIdValidError({ message: "Failed to assert post id valid" });
  }
});
