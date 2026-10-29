import type { KeyboardShortcutCommand } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe, Record } from "effect";

const STORY_BACKSPACE_KEYS = [
  "Backspace",
  "Mod-Backspace",
  "Shift-Backspace",
  "Alt-Backspace",
  "Ctrl-h",
] as const;

const STORY_DELETE_KEYS = ["Delete", "Mod-Delete", "Alt-Delete", "Ctrl-d"] as const;

const bindKeys = (keys: ReadonlyArray<string>, command: KeyboardShortcutCommand) =>
  Record.fromEntries(Array.map(keys, (key) => [key, command] as const));

export const bindStoryBackspace = (command: KeyboardShortcutCommand) =>
  bindKeys(STORY_BACKSPACE_KEYS, command);

export const bindStoryDelete = (command: KeyboardShortcutCommand) =>
  bindKeys(STORY_DELETE_KEYS, command);

export const storyCursor = (state: EditorState) =>
  pipe(
    Option.liftPredicate(
      state.selection,
      (selection): selection is TextSelection => selection instanceof TextSelection,
    ),
    Option.flatMapNullable((selection) => selection.$cursor),
  );

export const siblingBeforeTextblock = ($cursor: ResolvedPos) =>
  pipe(
    Option.liftPredicate($cursor, (pos) => pos.parent.isTextblock && pos.parentOffset === 0),
    Option.flatMapNullable((pos) => pos.doc.resolve(pos.before()).nodeBefore),
  );

export const siblingAfterTextblock = ($cursor: ResolvedPos) =>
  pipe(
    Option.liftPredicate(
      $cursor,
      (pos) => pos.parent.isTextblock && pos.parentOffset === pos.parent.content.size,
    ),
    Option.flatMapNullable((pos) => pos.doc.resolve(pos.after()).nodeAfter),
  );
