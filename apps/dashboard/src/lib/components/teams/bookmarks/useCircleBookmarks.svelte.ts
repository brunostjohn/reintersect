import type {
  AddBookmarkInput,
  AddFolderWithLinkInput,
  BookmarkMoveDirection,
  BookmarkMoveIntent,
  BookmarkMoveMethod,
  BookmarkResource,
  BookmarkRow,
  UpdateBookmarkInput,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { Option } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { bookmarkWebRef, bookmarkWebRefs, faviconsByRef } from "./bookmarkFavicons";
import { foldersOf, moveBookmarkIntent, moveToFolderIntent, siblingsOf } from "./bookmarkTree";

interface UseCircleBookmarksOptions {
  readonly teamId: string;
  readonly rows?: ReadonlyArray<BookmarkRow>;
  readonly resources?: ReadonlyArray<BookmarkResource>;
}

export class CircleBookmarksState {
  readonly #teamId;
  readonly #providedRows;
  readonly #query;
  readonly #providedResources;
  readonly #resourcesQuery;
  readonly #add = useZeroMutation(() => ({
    mutator: mutators.teamBookmark.add,
    errorMessage: m.circles_bookmarks_add_failed(),
    key: (args: { id: string }) => args.id,
  }));
  readonly #update = useZeroMutation(() => ({
    mutator: mutators.teamBookmark.update,
    errorMessage: m.circles_bookmarks_save_failed(),
    key: (args: { id: string }) => args.id,
  }));
  readonly #move = useZeroMutation(() => ({
    mutator: mutators.teamBookmark.move,
    errorMessage: m.circles_bookmarks_move_failed(),
    key: (args: { id: string }) => args.id,
  }));
  readonly #remove = useZeroMutation(() => ({
    mutator: mutators.teamBookmark.remove,
    errorMessage: m.circles_bookmarks_remove_failed(),
    key: (args: { id: string }) => args.id,
  }));

  readonly #rows;
  readonly #folders;
  readonly #webRefs;
  readonly #favicons;

  constructor(options: () => UseCircleBookmarksOptions) {
    this.#teamId = $derived(options().teamId);
    this.#providedRows = $derived(options().rows);
    this.#query = useZeroQuery(() =>
      this.#providedRows === undefined
        ? queries.teamBookmarks.forCircle({ teamId: this.#teamId })
        : undefined,
    );
    this.#rows = $derived(this.#providedRows ?? this.#query.current ?? []);
    this.#folders = $derived(foldersOf(this.#rows));
    this.#providedResources = $derived(options().resources);
    this.#webRefs = $derived(bookmarkWebRefs(this.#rows.map((row) => row.href)));
    this.#resourcesQuery = useZeroQuery(() =>
      this.#providedResources === undefined && this.#webRefs.length > 0
        ? queries.connectorResources.byRefs({ provider: "Web", externalRefs: this.#webRefs })
        : undefined,
    );
    this.#favicons = $derived(
      faviconsByRef(this.#providedResources ?? this.#resourcesQuery.current ?? []),
    );
  }

  get rows() {
    return this.#rows;
  }

  get folders() {
    return this.#folders;
  }

  get count() {
    return this.#rows.length;
  }

  get atLimit() {
    return this.#rows.length >= TEAM_BOOKMARK_LIMIT;
  }

  get loading() {
    return this.#providedRows === undefined && this.#query.loading;
  }

  get incompleteWithData() {
    return this.#providedRows === undefined && this.#query.incompleteWithData;
  }

  get error() {
    return this.#providedRows === undefined ? this.#query.error : undefined;
  }

  faviconFor(href: string | null) {
    return Option.getOrNull(
      Option.flatMap(Option.fromNullable(href), bookmarkWebRef).pipe(
        Option.flatMap((ref) => Option.fromNullable(this.#favicons.get(ref))),
      ),
    );
  }

  refetch() {
    this.#query.refetch();
  }

  isPendingFor(id: string) {
    return (
      this.#add.isPendingFor(id) ||
      this.#update.isPendingFor(id) ||
      this.#move.isPendingFor(id) ||
      this.#remove.isPendingFor(id)
    );
  }

  add(input: AddBookmarkInput) {
    const id = createId();
    const lastSibling = siblingsOf({ rows: this.#rows, parentId: input.parentId }).at(-1);

    void this.#add.mutate({
      id,
      teamId: this.#teamId,
      parentId: input.parentId,
      kind: input.kind,
      name: input.name,
      href: input.href,
      emoji: input.emoji,
      position: generateKeyBetween(lastSibling?.position ?? null, null),
    });

    return id;
  }

  addFolderWithLink({ folderName, folderEmoji, link }: AddFolderWithLinkInput) {
    const folderId = this.add({
      parentId: null,
      kind: "folder",
      name: folderName,
      href: null,
      emoji: folderEmoji,
    });
    const linkId = this.add({
      parentId: folderId,
      kind: "link",
      name: link.name,
      href: link.href,
      emoji: link.emoji,
    });

    return { folderId, linkId };
  }

  update(input: UpdateBookmarkInput) {
    void this.#update.mutate({
      id: input.id,
      name: input.name,
      href: input.href,
      emoji: input.emoji,
    });
  }

  remove(id: string) {
    void this.#remove.mutate({ id });
  }

  reorder(intent: BookmarkMoveIntent, method: BookmarkMoveMethod) {
    void this.#move.mutate({
      id: intent.id,
      parentId: intent.parentId,
      position: intent.position,
      beforeId: intent.beforeId,
      afterId: intent.afterId,
      method,
    });
  }

  canMove(id: string, direction: BookmarkMoveDirection) {
    return moveBookmarkIntent({ rows: this.#rows, id, direction }) !== null;
  }

  move(id: string, direction: BookmarkMoveDirection) {
    const intent = moveBookmarkIntent({ rows: this.#rows, id, direction });

    if (intent !== null) this.reorder(intent, "menu");
  }

  moveToFolder(id: string, folderId: string | null) {
    const intent = moveToFolderIntent({ rows: this.#rows, id, folderId });

    if (intent !== null) this.reorder(intent, "menu");

    return intent;
  }
}

export const useCircleBookmarks = (options: () => UseCircleBookmarksOptions) =>
  new CircleBookmarksState(options);
