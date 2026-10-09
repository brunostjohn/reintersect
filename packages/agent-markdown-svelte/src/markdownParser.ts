import type { MarkdownBlockPatch } from "./types";
import {
  createParseBlocksCache,
  lex,
  parseBlocks,
  parseIncompleteMarkdown,
} from "svelte-streamdown/parser";
import { foldInlineTags, joinInlineTagBlocks } from "./inlineTagBlocks";
import { AGENT_MARKDOWN_EXTENSIONS } from "./inlineTagExtension";

export const MARKDOWN_SYNC_LIMIT = 32_768;
export const MARKDOWN_BLOCK_BATCH_SIZE = 8;

export class MarkdownParser {
  readonly #cache = createParseBlocksCache();
  #blocks: readonly string[] = [];

  parse(content: string): MarkdownBlockPatch {
    const blocks = joinInlineTagBlocks(
      content,
      parseBlocks(content, AGENT_MARKDOWN_EXTENSIONS, this.#cache),
    );
    const changes = blocks.flatMap((block, index) =>
      block === this.#blocks[index]
        ? []
        : [
            {
              index,
              tokens: foldInlineTags(
                lex(parseIncompleteMarkdown(block.trim()), AGENT_MARKDOWN_EXTENSIONS),
              ),
            },
          ],
    );

    this.#blocks = blocks;

    return { length: blocks.length, changes };
  }
}
