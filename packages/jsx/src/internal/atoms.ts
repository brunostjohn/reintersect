import type { CompileElementOptions } from "#internal/types";
import { Effect } from "effect";
import { decodeAttribute } from "#internal/attributes";
import { compileLeafChildren, makeNode } from "#internal/nodeStructure";
import { readProperties } from "#internal/validation";
import { CustomEmojiNameSchema, NonBlankStringSchema, VideoMomentAttrsSchema } from "#schema/attrs";

export const compileVideo = Effect.fn("@reintersect/jsx/compileVideo")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileElementOptions) {
  const properties = yield* readProperties(element, ["assetId"], path);
  const id = yield* decodeAttribute({
    attribute: "assetId",
    element: "video",
    path,
    refinement: "blank",
    schema: NonBlankStringSchema,
    value: properties.assetId,
  });

  yield* compileLeafChildren(element, state, path, compileChildren);
  return makeNode("video", "block", path, {
    attrs: { aspectRatio: null, durationMs: null, id, size: 0, title: "", type: null },
  });
});

export const compileVideoMoment = Effect.fn("@reintersect/jsx/compileVideoMoment")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileElementOptions) {
  const properties = yield* readProperties(element, ["assetId", "label", "timeMs"], path);
  const assetId = yield* decodeAttribute({
    attribute: "assetId",
    element: "videoMoment",
    path,
    refinement: "blank",
    schema: VideoMomentAttrsSchema.fields.assetId,
    value: properties.assetId,
  });
  const timeMs = yield* decodeAttribute({
    attribute: "timeMs",
    element: "videoMoment",
    path,
    schema: VideoMomentAttrsSchema.fields.timeMs,
    value: properties.timeMs,
  });
  const label = yield* decodeAttribute({
    attribute: "label",
    element: "videoMoment",
    path,
    schema: VideoMomentAttrsSchema.fields.label,
    value: properties.label,
  });

  yield* compileLeafChildren(element, state, path, compileChildren);
  return makeNode("videoMoment", "inline", path, { attrs: { assetId, label, timeMs } });
});

export const compileCustomEmoji = Effect.fn("@reintersect/jsx/compileCustomEmoji")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileElementOptions) {
  const properties = yield* readProperties(element, ["id", "name"], path);
  const id = yield* decodeAttribute({
    attribute: "id",
    element: "customEmoji",
    path,
    refinement: "blank",
    schema: NonBlankStringSchema,
    value: properties.id,
  });
  const name = yield* decodeAttribute({
    attribute: "name",
    element: "customEmoji",
    path,
    refinement: "invalid-format",
    schema: CustomEmojiNameSchema,
    value: properties.name,
  });

  yield* compileLeafChildren(element, state, path, compileChildren);
  return makeNode("customEmoji", "inline", path, { attrs: { id, name } });
});
