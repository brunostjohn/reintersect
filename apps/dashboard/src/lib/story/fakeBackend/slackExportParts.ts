// i18n-ignore-file: storybook playground

import type { FlowWorld } from "./world.svelte";
import {
  SlackExportPartLimitError,
  SlackExportPartTooLargeError,
  SlackExportUploadMissingError,
  SlackImportNotFoundError,
  SlackImportStateError,
} from "@reintersect/effect/errors";
import { Array, Effect, Option } from "effect";
import { exportPartRow } from "./slackRows";

export const FAKE_UPLOAD_ORIGIN = "https://storybook.invalid/uploads";

const MAX_PART_BYTES = 2 * 1024 ** 3;
const MAX_PARTS = 20;
const UPLOAD_TTL_MS = 60 * 60_000;

export const stateError = (expected: string) =>
  Effect.fail(new SlackImportStateError({ expected }));

export const activeImport = (world: FlowWorld, importId: string) =>
  Effect.gen(function* () {
    const { fields } = world.slack;

    if (fields === null || fields.id !== importId) return yield* new SlackImportNotFoundError();

    return fields;
  });

const findPart = (world: FlowWorld, partId: string) =>
  Effect.gen(function* () {
    const part = Option.getOrUndefined(world.slack.findPart(partId));

    if (part === undefined) return yield* new SlackImportNotFoundError();

    return part;
  });

const uploadTarget = (partId: string) => ({
  partId,
  uploadUrl: `${FAKE_UPLOAD_ORIGIN}/${partId}`,
  expiresAt: new Date(Date.now() + UPLOAD_TTL_MS),
});

interface ReserveOptions {
  readonly importId: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly partId?: string;
}

const resignPart = (world: FlowWorld, { fileName, sizeBytes, partId }: Required<ReserveOptions>) =>
  Effect.gen(function* () {
    const part = yield* findPart(world, partId);

    if (part.status !== "reserved") return yield* stateError("reserved");

    world.slack.patchPart(partId, { fileName, sizeBytes });

    return uploadTarget(partId);
  });

const reserveNewPart = (world: FlowWorld, { importId, fileName, sizeBytes }: ReserveOptions) =>
  Effect.gen(function* () {
    const { slack } = world;
    const live = Array.filter(slack.parts, (part) => part.status !== "failed");

    if (live.length >= MAX_PARTS) {
      return yield* new SlackExportPartLimitError({ maxParts: MAX_PARTS });
    }

    const id = slack.ids.make("part");

    slack.parts.push(exportPartRow({ id, importId, fileName, sizeBytes, createdAt: Date.now() }));

    return uploadTarget(id);
  });

export const reserveExportPart = (world: FlowWorld, options: ReserveOptions) =>
  Effect.gen(function* () {
    const fields = yield* activeImport(world, options.importId);

    if (fields.status !== "active") return yield* stateError("active");
    if (fields.messagesStatus === "completed" || fields.filesStatus === "completed") {
      return yield* stateError("history not finished");
    }
    if (options.sizeBytes > MAX_PART_BYTES) {
      return yield* new SlackExportPartTooLargeError({ maxBytes: MAX_PART_BYTES });
    }

    const { partId } = options;

    if (partId === undefined) return yield* reserveNewPart(world, options);

    return yield* resignPart(world, { ...options, partId });
  });

export const completeExportPart = (world: FlowWorld, partId: string) =>
  Effect.gen(function* () {
    const part = yield* findPart(world, partId);
    const fields = yield* activeImport(world, part.importId);

    if (part.status !== "reserved" && part.status !== "uploaded") {
      return { partId, status: part.status };
    }
    if (fields.status !== "active") return yield* stateError("active");
    if (!Array.contains(world.slack.uploadedParts, partId)) {
      return yield* new SlackExportUploadMissingError();
    }

    world.slack.patchPart(partId, { status: "uploaded", uploadedAt: Date.now() });
    world.worker.inspectPart(partId);

    return { partId, status: "uploaded" as const };
  });
