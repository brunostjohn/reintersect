import "@reintersect/tiptap-svelte/tiptap.css";
import type { StreamdownProps } from "svelte-streamdown";

export const AGENT_MARKDOWN_CLASS =
  "tiptapEditor text-foreground flex-1 pt-2 break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0";

export const AGENT_MARKDOWN_THEME = {
  h1: { base: "tiptap-heading" },
  h2: { base: "tiptap-heading" },
  h3: { base: "tiptap-heading" },
  h4: { base: "mt-6 mb-3 text-base font-semibold leading-[1.3]" },
  h5: { base: "mt-6 mb-3 text-base font-semibold leading-[1.3]" },
  h6: { base: "mt-6 mb-3 text-base font-semibold leading-[1.3]" },
  blockquote: { base: "border-l-0" },
  ol: { base: "ml-0 list-outside pl-6 whitespace-normal text-foreground" },
  ul: { base: "ml-0 list-outside list-disc pl-6 whitespace-normal text-foreground" },
  link: { base: "font-normal" },
  table: {
    base: "border-card-foreground/15 max-w-full overflow-x-auto",
    table: "min-w-full w-full sm:w-max [&:has(th:nth-child(4))]:w-max",
  },
  td: {
    base: "min-w-[6rem] max-w-[16rem] sm:min-w-[12rem] sm:max-w-[32rem] px-3 py-2 align-top [overflow-wrap:anywhere]",
  },
  th: {
    base: "min-w-[6rem] max-w-[16rem] sm:min-w-[12rem] sm:max-w-[32rem] px-3 py-2 align-top [overflow-wrap:anywhere]",
  },
  math: { block: "max-w-full overflow-x-auto" },
  mermaid: { base: "border-card-foreground/15 min-h-0" },
} satisfies StreamdownProps["theme"];

export const AGENT_MERMAID_THEME_VARIABLES = {
  light: {
    darkMode: false,
    background: "#ffffff",
    primaryColor: "#f4f4f5",
    primaryTextColor: "#09090b",
    primaryBorderColor: "#d4d4d8",
    secondaryColor: "#fafafa",
    tertiaryColor: "#ffffff",
    lineColor: "#52525b",
    textColor: "#09090b",
    edgeLabelBackground: "#ffffff",
    clusterBkg: "#fafafa",
    clusterBorder: "#e4e4e7",
  },
  dark: {
    darkMode: true,
    background: "#09090b",
    primaryColor: "#27272a",
    primaryTextColor: "#fafafa",
    primaryBorderColor: "#3f3f46",
    secondaryColor: "#18181b",
    tertiaryColor: "#111113",
    lineColor: "#71717a",
    textColor: "#fafafa",
    edgeLabelBackground: "#09090b",
    clusterBkg: "#18181b",
    clusterBorder: "#3f3f46",
  },
};
