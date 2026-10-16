import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

export const BLOCK_UI_PROSE_HEADING_CLASS = {
  1: ["m-0", BLOCK_UI_TYPE.sectionTitle].join(" "),
  2: ["m-0", BLOCK_UI_TYPE.label].join(" "),
  3: ["m-0", BLOCK_UI_TYPE.label].join(" "),
} as const;

export const BLOCK_UI_PROSE_CLASS = [
  "[&>*+*]:mt-2.5 [&_p]:m-0 [&_li>p]:m-0",
  "[&>[data-prose-heading]:not(:first-child)]:mt-4",
  "[&_ul]:m-0 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:m-0 [&_ol]:list-decimal [&_ol]:ps-5 [&_ul_ul]:list-[circle]",
  "[&_li+li]:mt-1 [&_li>ul]:mt-1 [&_li>ol]:mt-1 [&_li::marker]:text-tone-neutral",
  "[&_blockquote]:relative [&_blockquote]:m-0 [&_blockquote]:ps-3.5 [&_blockquote]:italic [&_blockquote]:text-tone-neutral",
  "[&_blockquote::before]:absolute [&_blockquote::before]:inset-y-0.5 [&_blockquote::before]:start-0 [&_blockquote::before]:w-[3px] [&_blockquote::before]:rounded-full [&_blockquote::before]:bg-muted-foreground/40 [&_blockquote::before]:content-['']",
  "[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-card-foreground/15 [&_pre]:bg-muted/70 [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:leading-[1.6]",
  "[&>[data-node-view-wrapper]>div]:my-0",
].join(" ");

export const BLOCK_UI_QUOTE_CLASS = [
  "relative m-0 ps-3.5 italic text-tone-neutral [&_p+p]:mt-2 [&_p]:m-0",
  "before:absolute before:inset-y-0.5 before:start-0 before:w-[3px] before:rounded-full before:bg-muted-foreground/40 before:content-['']",
].join(" ");
