import type { JSONContent } from "@tiptap/core";
import { Array, Option, pipe, String } from "effect";

export interface DocumentPerson {
  readonly memberId: string;
  readonly firstName: string;
}

export interface DocumentUpload {
  readonly id: string;
  readonly kind: "image" | "file";
  readonly url: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly width: number | null;
  readonly height: number | null;
}

export interface ChatDocumentOptions {
  readonly text: string;
  readonly people: ReadonlyArray<DocumentPerson>;
  readonly uploads: ReadonlyArray<DocumentUpload>;
}

const TOKEN = /(@[A-Za-z][\w-]*|\[ref:[^\]\s]+\])/;
const REFERENCE = /^\[ref:([^\]\s]+)\]$/;
const GITHUB = /^github:(pr|issue):(\d+)$/;
const LINEAR = /^linear:([A-Z]+-\d+)$/;
const URL_REFERENCE = /^url:(https:\/\/\S+)$/;
const GITHUB_REPOSITORY = "acme/launch";

export const textNode = (text: string): JSONContent => ({ type: "text", text });

const mentionNode = (attrs: {
  readonly itemType: string;
  readonly id: string;
  readonly text: string;
}) => ({
  type: "mention",
  attrs: { ...attrs, emoji: null, contextLabel: null },
});

const referenceNode = (provider: string, identifier: string, url: string): JSONContent => ({
  type: "externalReference",
  attrs: { provider, identifier, url, title: null },
});

const referenceFor = (key: string) =>
  pipe(
    Option.fromNullable(GITHUB.exec(key)),
    Option.map(([, kind, number]) =>
      referenceNode(
        "github",
        `${GITHUB_REPOSITORY}#${number}`,
        `https://github.com/${GITHUB_REPOSITORY}/${kind === "pr" ? "pull" : "issues"}/${number}`,
      ),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(LINEAR.exec(key)), ([, identifier = ""]) =>
        referenceNode("linear", identifier, `https://linear.app/acme/issue/${identifier}`),
      ),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(URL_REFERENCE.exec(key)), ([, href = ""]) => ({
        type: "text",
        text: href,
        marks: [{ type: "link", attrs: { href } }],
      })),
    ),
  );

const segmentNode =
  (people: ReadonlyArray<DocumentPerson>) =>
  (segment: string): JSONContent => {
    if (segment.toLowerCase() === "@reintersect") {
      return mentionNode({ itemType: "reintersect", id: "reintersect", text: "Reintersect" });
    }

    return pipe(
      Option.fromNullable(REFERENCE.exec(segment)),
      Option.flatMap(([, key = ""]) => referenceFor(key)),
      Option.orElse(() =>
        pipe(
          Option.liftPredicate(segment, (token) => token.startsWith("@")),
          Option.flatMap((token) =>
            Array.findFirst(
              people,
              ({ firstName }) => firstName.toLowerCase() === token.slice(1).toLowerCase(),
            ),
          ),
          Option.map(({ memberId, firstName }) =>
            mentionNode({ itemType: "person", id: memberId, text: firstName }),
          ),
        ),
      ),
      Option.getOrElse(() => textNode(segment)),
    );
  };

const uploadNode = (upload: DocumentUpload): JSONContent =>
  upload.kind === "image"
    ? {
        type: "image",
        attrs: {
          id: upload.id,
          src: upload.url,
          alt: upload.fileName,
          title: upload.fileName,
          width: upload.width,
          height: upload.height,
          blurhash: null,
        },
      }
    : {
        type: "file",
        attrs: {
          id: upload.id,
          title: upload.fileName,
          type: upload.mimeType,
          size: upload.fileSize,
        },
      };

const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph", content: [] };

export const chatDocument = ({ text, people, uploads }: ChatDocumentOptions): JSONContent => {
  const toNode = segmentNode(people);
  const content = [
    ...pipe(
      String.split(text, "\n"),
      Array.filter((line) => line.trim() !== ""),
      Array.map(
        (line): JSONContent => ({
          type: "paragraph",
          content: pipe(
            line.split(TOKEN),
            Array.filter((segment) => segment !== ""),
            Array.map(toNode),
          ),
        }),
      ),
    ),
    ...Array.map(uploads, uploadNode),
  ];

  return { type: "doc", content: Array.isNonEmptyArray(content) ? content : [EMPTY_PARAGRAPH] };
};

export const textDocument = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: text === "" ? [] : [textNode(text)] }],
});
