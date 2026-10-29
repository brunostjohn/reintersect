import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { updateYFragment, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { Either, Encoding, pipe } from "effect";
import * as Y from "yjs";
import { LENS_ORIGIN } from "#collab/host/origins";
import { StoryFragmentInvalid } from "#collab/types";

interface ReadFragmentOptions {
  readonly doc: Y.Doc;
  readonly schema: ProseMirrorSchema;
}

export const readFragment = ({ doc, schema }: ReadFragmentOptions) =>
  pipe(
    Either.liftPredicate(
      doc.getXmlFragment(STORY_FRAGMENT),
      (fragment) => fragment.length > 0,
      () => new StoryFragmentInvalid({ reason: "empty" }),
    ),
    Either.flatMap((fragment) =>
      Either.try({
        try: () => schema.nodeFromJSON(yXmlFragmentToProsemirrorJSON(fragment)),
        catch: () => new StoryFragmentInvalid({ reason: "invalidJson" }),
      }),
    ),
    Either.flatMap((node) =>
      Either.try({
        try: () => node.check(),
        catch: () => new StoryFragmentInvalid({ reason: "invalidStructure" }),
      }).pipe(Either.map(() => node)),
    ),
  );

interface WriteFragmentOptions {
  readonly doc: Y.Doc;
  readonly node: Node;
}

export const writeFragment = ({ doc, node }: WriteFragmentOptions) =>
  doc.transact(
    () =>
      updateYFragment(doc, doc.getXmlFragment(STORY_FRAGMENT), node, {
        mapping: new Map(),
        isOMark: new Map(),
      }),
    LENS_ORIGIN,
  );

export const encodeUpdate = (update: Uint8Array) => Encoding.encodeBase64(update);

export const decodeUpdate = (base64: string) => Encoding.decodeBase64(base64);

export const mergeUpdates = (updates: ReadonlyArray<Uint8Array>) => Y.mergeUpdates([...updates]);

export const encodeState = (doc: Y.Doc) => encodeUpdate(Y.encodeStateAsUpdate(doc));
