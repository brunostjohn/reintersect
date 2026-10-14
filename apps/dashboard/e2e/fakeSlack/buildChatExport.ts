import { writeFile } from "node:fs/promises";
import { buildExportZip } from "@reintersect/slack-export/testing";
import { Effect, Option } from "effect";
import { fakeSlackChatExport } from "./chatExport";

const MILLIS_PER_SECOND = 1000;

const outputPath = Option.getOrThrowWith(
  Option.fromNullable(process.argv[2]),
  () => new Error("Pass the path to write the export zip to."),
);

await buildExportZip(fakeSlackChatExport(Math.floor(Date.now() / MILLIS_PER_SECOND))).pipe(
  Effect.flatMap((bytes) => Effect.promise(() => writeFile(outputPath, bytes))),
  Effect.runPromise,
);
