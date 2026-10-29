import { Option, pipe, Schema } from "effect";

interface StoryDataAttributeOptions {
  readonly key: string;
  readonly html: string;
}

interface StoryJsonAttributeOptions extends StoryDataAttributeOptions {
  readonly fallback: unknown;
}

export const storyDataAttribute = ({ key, html }: StoryDataAttributeOptions) => ({
  default: null,
  parseHTML: (element: HTMLElement) => element.getAttribute(html),
  renderHTML: (attributes: Record<string, unknown>) =>
    pipe(
      Schema.decodeUnknownOption(Schema.String)(attributes[key]),
      Option.match({ onNone: () => ({}), onSome: (value) => ({ [html]: value }) }),
    ),
});

export const storyJsonAttribute = ({ key, html, fallback }: StoryJsonAttributeOptions) => ({
  default: fallback,
  parseHTML: (element: HTMLElement) =>
    pipe(
      Option.fromNullable(element.getAttribute(html)),
      Option.flatMap(Schema.decodeOption(Schema.parseJson())),
      Option.getOrElse(() => fallback),
    ),
  renderHTML: (attributes: Record<string, unknown>) => ({
    [html]: JSON.stringify(attributes[key] ?? fallback),
  }),
});
