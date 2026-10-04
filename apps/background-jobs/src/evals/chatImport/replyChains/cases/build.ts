import type {
  CaseChannel,
  CaseMessage,
  ReplyChainCase,
  ReplyChainCategory,
} from "#evals/chatImport/replyChains/types";
import { Array, Option } from "effect";

export type Line = readonly [by: number, text: string, to?: number | "starter", files?: number];

export interface CaseOptions {
  readonly hard?: boolean;
  readonly channel?: CaseChannel;
  readonly starter?: readonly [by: number, text: string];
}

const rootTarget = (hasStarter: boolean) => (hasStarter ? ("starter" as const) : null);

const toMessage = ([by, text, to, files]: Line, index: number, hasStarter: boolean) => ({
  by,
  text,
  to: index === 0 ? rootTarget(hasStarter) : (to ?? index - 1),
  files: files ?? 0,
});

export const channel = (
  name: string,
  category: string | null,
  kind: CaseChannel["kind"] = "text",
) => ({ name, kind, category });

export const casesFor =
  (category: ReplyChainCategory, defaultChannel: CaseChannel) =>
  (id: string, promote: boolean, lines: ReadonlyArray<Line>, options: CaseOptions = {}) => {
    const starter = Option.map(
      Option.fromNullable(options.starter),
      ([by, text]): CaseMessage => ({ by, text, to: null, files: 0 }),
    );

    return {
      id,
      category,
      promote,
      hard: options.hard ?? false,
      channel: options.channel ?? defaultChannel,
      starter: Option.getOrNull(starter),
      messages: Array.map(lines, (line, index) => toMessage(line, index, Option.isSome(starter))),
    } satisfies ReplyChainCase;
  };
