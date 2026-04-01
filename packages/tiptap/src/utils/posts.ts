import type { ExtensionType } from "@reintersect/ui/extensions";
import type { JSONContent } from "@tiptap/core";
import { Effect } from "effect";
import removeMarkdown from "remove-markdown";
import slugifyLib from "slugify";
import {
  AssertPostIdValidError,
  ConvertToTextError,
  MarkdownConvertError,
  SlugifyError,
} from "@/errors/markdownConvert";
import { convertToMarkdownConsistentWithBrowser } from "@/utils/markdownConvert";

export const convertToMarkdown = Effect.fn("convertToMarkdown")(function* (
  postType: ExtensionType,
  content: JSONContent,
) {
  return yield* Effect.try(() => convertToMarkdownConsistentWithBrowser(content, postType)).pipe(
    Effect.mapError(
      (e) =>
        new MarkdownConvertError({ message: "Failed to convert to markdown", originalError: e }),
    ),
  );
});

export const convertToText = Effect.fn("convertToText")(function* (
  postType: ExtensionType,
  content: JSONContent,
  options?: Parameters<typeof removeMarkdown>[1],
) {
  const markdown = yield* convertToMarkdown(postType, content);

  return yield* Effect.try(() => removeMarkdown(markdown, options)).pipe(
    Effect.mapError(
      (e) => new ConvertToTextError({ message: "Failed to convert to text", originalError: e }),
    ),
  );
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
  const text = yield* convertToText("title", title);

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
    return yield* Effect.fail(
      new AssertPostIdValidError({ message: "Failed to assert post id valid" }),
    );
  }
});
