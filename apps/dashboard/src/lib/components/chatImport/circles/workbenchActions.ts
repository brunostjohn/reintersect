import type { CirclesDraft } from "./circlesDraft.svelte";
import type { SourceCopy } from "./sourceCopy";
import type {
  CircleKind,
  CircleVisibility,
  DropTarget,
  ExistingCircle,
  NewCircleOptions,
} from "./types";
import type { PickerRequest, WorkbenchState } from "./workbenchState.svelte";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";
import { toast } from "svelte-sonner";
import { draftChannelLabel } from "./channelKind";
import { circleDisplayName, circleKeyOf, suggestedCircleName } from "./circleDraftGroup";

const UNDO_TOAST_ID = "chat-import-circles-undo";

const UNDO_TOAST_MS = 10_000;

interface CountedMessages {
  readonly one: (channel: string) => string;
  readonly many: (count: number) => string;
}

export interface WorkbenchActionsOptions {
  readonly draft: CirclesDraft;
  readonly workbench: WorkbenchState;
  readonly copy: () => SourceCopy;
}

export const dismissUndoToast = () => {
  toast.dismiss(UNDO_TOAST_ID);
};

export class WorkbenchActions {
  readonly #draft: CirclesDraft;
  readonly #workbench: WorkbenchState;
  readonly #copy: () => SourceCopy;

  constructor({ draft, workbench, copy }: WorkbenchActionsOptions) {
    this.#draft = draft;
    this.#workbench = workbench;
    this.#copy = copy;
  }

  circleName = (key: string) =>
    Option.match(this.#draft.overview.circle(key), {
      onNone: () => m.chat_import_untitled_circle(),
      onSome: circleDisplayName,
    });

  channelName = (id: string) =>
    Option.match(this.#draft.overview.channel(id), {
      onNone: () => "",
      onSome: draftChannelLabel,
    });

  pickerTitle = (request: PickerRequest) => {
    if (request.kind === "merge") {
      return m.chat_import_picker_merge({ circle: this.circleName(request.key) });
    }

    return Option.match(Array.head(request.ids), {
      onNone: () => "",
      onSome: (id) => {
        const channel = this.channelName(id);

        if (request.ids.length > 1) {
          return m.chat_import_picker_move_many({ count: request.ids.length });
        }

        return request.mode === "bringBack"
          ? m.chat_import_picker_bring_back({ channel })
          : m.chat_import_picker_move_one({ channel });
      },
    });
  };

  move = (ids: readonly string[], key: string) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.moveChannels(ids, key),
      this.#counted(ids, {
        one: (channel) => m.chat_import_moved_one({ channel, circle }),
        many: (count) => m.chat_import_moved_many({ count, circle }),
      }),
    );
  };

  fold = (id: string, key: string) =>
    this.#commit(
      () => this.#draft.foldChannel(id, key),
      () =>
        m.chat_import_folded_one({ channel: this.channelName(id), circle: this.circleName(key) }),
    );

  unfold = (id: string, key: string) =>
    this.#commit(
      () => this.#draft.moveChannels([id], key),
      () =>
        m.chat_import_unfolded_one({
          channel: this.channelName(id),
          circle: this.circleName(key),
        }),
    );

  leave = (ids: readonly string[]) =>
    this.#commit(
      () => this.#draft.leaveBehind(ids),
      this.#counted(ids, {
        one: (channel) => this.#copy().leftOne({ channel }),
        many: (count) => this.#copy().leftMany({ count }),
      }),
    );

  bringBack = (id: string, target?: string) =>
    this.#commit(
      () => this.#draft.bringBack(id, target),
      () => this.#broughtBack(id),
    );

  bringBackPeople = () => {
    const ids = Array.map(this.#draft.review.suggestions.people, ({ id }) => id);

    return this.#commit(
      () => this.#draft.bringBackPeople(),
      () =>
        pipe(
          Array.head(ids),
          Option.filter(() => ids.length === 1),
          Option.match({
            onNone: () => m.chat_import_brought_back_many({ count: ids.length }),
            onSome: this.#broughtBack,
          }),
        ),
    );
  };

  asOwnCircle = (id: string) => this.createCircle([id], suggestedCircleName(this.channelName(id)));

  createCircle = (ids: readonly string[], name: string) =>
    Option.map(this.#draft.createCircle(ids, name), (key) => {
      this.#notify(
        m.chat_import_created_circle({ count: ids.length, circle: this.circleName(key) }),
      );
      return key;
    });

  addCircle = (options: NewCircleOptions) => {
    const key = this.#draft.addCircle(options);

    dismissUndoToast();
    this.#workbench.announce(m.chat_import_added_circle({ circle: this.circleName(key) }));
    return key;
  };

  removeCircle = (key: string) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.removeCircle(key),
      () => m.chat_import_removed_circle({ circle }),
    );
  };

  drop = (ids: readonly string[], target: DropTarget) =>
    Match.value(target).pipe(
      Match.when({ kind: "circle" }, ({ key }) => this.#placeInto(ids, key)),
      Match.when({ kind: "conversations" }, () => this.#foldInPlace(ids)),
      Match.when({ kind: "staying" }, () => this.leave(ids)),
      Match.exhaustive,
    );

  merge = (from: string, into: string) => {
    const message = m.chat_import_merged({
      from: this.circleName(from),
      into: this.circleName(into),
    });

    return this.#commit(
      () => this.#draft.mergeCircle(from, into),
      () => message,
    );
  };

  setIncluded = (key: string, included: boolean) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.setIncluded(key, included),
      () =>
        included
          ? m.chat_import_included_circle({ circle })
          : m.chat_import_excluded_circle({ circle }),
    );
  };

  setVisibility = (key: string, visibility: CircleVisibility) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.setVisibility(key, visibility),
      () =>
        visibility === "private"
          ? m.chat_import_made_private({ circle })
          : m.chat_import_made_public({ circle }),
    );
  };

  setKind = (key: string, kind: CircleKind) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.setKind(key, kind),
      () =>
        kind === "chat"
          ? m.chat_import_kind_set_chat({ circle })
          : m.chat_import_kind_set_posts({ circle }),
    );
  };

  setDestination = (key: string, destination: Option.Option<ExistingCircle>) =>
    this.#commit(
      () => this.#draft.setDestination(key, destination),
      () =>
        Option.match(destination, {
          onNone: () => m.chat_import_destination_set_new({ circle: this.circleName(key) }),
          onSome: ({ name }) => m.chat_import_destination_set_existing({ circle: name }),
        }),
    );

  makePublic = (key: string) => {
    if (Array.isEmptyReadonlyArray(this.#draft.overview.unwidenedIn(key))) {
      return this.setVisibility(key, "public");
    }

    this.#workbench.askToWiden(key);
    return true;
  };

  widen = (key: string) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.widen(key),
      () => m.chat_import_made_public({ circle }),
    );
  };

  bringThreadOver = (id: string) => {
    const thread = this.#threadName(id);

    return this.#commit(
      () => this.#draft.bringThreadOver(id),
      () => m.chat_import_private_thread_brought_over({ thread }),
    );
  };

  leaveThreadOut = (id: string) => {
    const thread = this.#threadName(id);

    return this.#commit(
      () => this.#draft.leaveThreadOut(id),
      () => m.chat_import_private_thread_left_out_done({ thread }),
    );
  };

  reset = () =>
    this.#commit(
      () => this.#draft.resetToProposal(),
      () => m.chat_import_reset_done(),
    );

  acceptSuggestions = () => {
    const { inactive, feeds } = this.#draft.review.suggestions;
    const count = inactive.length + feeds.length;

    return this.#commit(
      () => this.#draft.acceptSuggestions(),
      () => this.#copy().leftMany({ count }),
    );
  };

  looksRight = (id: string, key: string) => {
    this.#draft.review.acceptLooksRight(id);
    this.#workbench.announce(
      m.chat_import_kept({ channel: this.channelName(id), circle: this.circleName(key) }),
    );
  };

  toggleSelected = (id: string) => this.#select(() => this.#draft.selection.toggle(id));

  selectAll = (ids: readonly string[]) => this.#select(() => this.#draft.selection.selectMany(ids));

  deselect = (ids: readonly string[]) =>
    this.#select(() => this.#draft.selection.deselectMany(ids));

  clearSelection = () => this.#select(() => this.#draft.selection.clear());

  undo = () => {
    if (!this.#draft.undo()) return;

    dismissUndoToast();
    this.#workbench.announce(m.chat_import_undone());
    this.#workbench.focus.toHeading();
  };

  #placeInto = (ids: readonly string[], key: string) => {
    const circle = this.circleName(key);

    return this.#commit(
      () => this.#draft.placeInto(ids, key),
      this.#counted(ids, {
        one: (channel) => m.chat_import_moved_one({ channel, circle }),
        many: (count) => m.chat_import_moved_many({ count, circle }),
      }),
    );
  };

  #foldInPlace = (ids: readonly string[]) => {
    const folded = (id: string) =>
      Option.exists(this.#draft.overview.placementOf(id), ({ kind }) => kind === "fold");
    const fresh = Array.filter(ids, (id) => !folded(id));

    return this.#commit(
      () => this.#draft.foldInPlace(fresh),
      () => {
        const now = Array.filter(fresh, folded);

        return Option.match(Array.head(now), {
          onNone: () => m.chat_import_folded_many({ count: 0 }),
          onSome: (id) =>
            now.length === 1
              ? this.#foldedOne(id)
              : m.chat_import_folded_many({ count: now.length }),
        });
      },
    );
  };

  #threadName = (id: string) =>
    Option.match(
      Array.findFirst(this.#draft.overview.threads, ({ channel }) => channel.id === id),
      { onNone: () => "", onSome: ({ channel }) => channel.name },
    );

  #foldedOne = (id: string) =>
    m.chat_import_folded_one({ channel: this.channelName(id), circle: this.#placedIn(id) });

  #broughtBack = (id: string) =>
    m.chat_import_brought_back({ channel: this.channelName(id), circle: this.#placedIn(id) });

  #placedIn = (id: string) =>
    pipe(
      this.#draft.overview.placementOf(id),
      Option.flatMap(circleKeyOf),
      Option.match({ onNone: () => "", onSome: this.circleName }),
    );

  #counted =
    (ids: readonly string[], { one, many }: CountedMessages) =>
    () =>
      Array.match(ids, {
        onEmpty: () => many(0),
        onNonEmpty: (all) =>
          all.length === 1 ? one(this.channelName(Array.headNonEmpty(all))) : many(all.length),
      });

  #select = (change: () => void) => {
    const { selection } = this.#draft;
    const idle = selection.size === 0;

    change();
    if (idle === (selection.size === 0)) return;

    this.#workbench.announce(idle ? m.chat_import_bulk_ready({ count: selection.size }) : "");
  };

  #commit = (change: () => boolean, message: () => string) => change() && this.#notify(message());

  #notify = (text: string) => {
    this.#workbench.announce(text);
    toast(text, {
      id: UNDO_TOAST_ID,
      duration: UNDO_TOAST_MS,
      action: { label: m.chat_import_undo(), onClick: () => this.undo() },
    });
    return true;
  };
}
