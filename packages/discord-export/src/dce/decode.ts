import type { DceExportFile } from "./types.ts";
import { Array, Effect, Option, ParseResult, Schema } from "effect";
import { DceExportDecodeError } from "#errors";
import { DceExportSchema, DceMessageSchema } from "./schema.ts";

const issuePaths = (error: ParseResult.ParseError) =>
  Array.dedupe(
    Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), (issue) =>
      issue.path.map(String).join("."),
    ),
  ).join(", ");

interface DecodeDceExportOptions {
  readonly entryName: string;
  readonly bytes: Uint8Array;
}

export const decodeDceExport = ({ entryName, bytes }: DecodeDceExportOptions) =>
  Schema.decodeUnknown(Schema.parseJson(DceExportSchema))(new TextDecoder().decode(bytes)).pipe(
    Effect.map((decoded): DceExportFile => {
      const messages = Array.map(decoded.messages, (message) =>
        Schema.decodeUnknownOption(DceMessageSchema)(message),
      );

      return {
        entryName,
        guild: decoded.guild,
        channel: decoded.channel,
        exportedAt: decoded.exportedAt ?? null,
        messages: Array.getSomes(messages),
        invalidCount: Array.filter(messages, Option.isNone).length,
      };
    }),
    Effect.catchTag("ParseError", (error) =>
      Effect.fail(
        new DceExportDecodeError({
          entryName,
          message: `Not a DiscordChatExporter JSON export (${issuePaths(error) || "root"})`,
        }),
      ),
    ),
  );
