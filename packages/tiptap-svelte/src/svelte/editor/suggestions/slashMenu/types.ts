import type { Editor, Range } from "@tiptap/core";
import type { Component } from "svelte";

export interface SlashMenuItem {
  title: string;
  description: string;
  alias: string[];
  icon: Component;
  readonly available?: () => boolean;
  command: (props: { editor: Editor; range: Range }) => void;
}

export interface SlashCommandOptions {
  contexts: Map<unknown, unknown>;
  items: SlashMenuItem[];
  menuLabel: string;
  dismissWhenEmpty: boolean;
}
