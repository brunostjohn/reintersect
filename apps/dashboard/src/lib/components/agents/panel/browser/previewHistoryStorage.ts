import type { PreviewHistory as History } from "./previewHistory";
import { Array, Option, Order, pipe, Record, Schema } from "effect";
import { PreviewHistory } from "./previewHistory";

export const PREVIEW_HISTORY_STORAGE_KEY = "reintersect::agents::browser-history";

export const PREVIEW_HISTORY_MAX_TABS = 20;

const StoredHistory = Schema.extend(PreviewHistory, Schema.Struct({ savedAt: Schema.Finite }));
type StoredHistory = typeof StoredHistory.Type;

const StoredHistories = Schema.parseJson(
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const readStorage = Option.liftThrowable(() => localStorage.getItem(PREVIEW_HISTORY_STORAGE_KEY));

const writeStorage = Option.liftThrowable((value: string) =>
  localStorage.setItem(PREVIEW_HISTORY_STORAGE_KEY, value),
);

const removeStorage = Option.liftThrowable(() =>
  localStorage.removeItem(PREVIEW_HISTORY_STORAGE_KEY),
);

const NEWEST_FIRST = Order.reverse(
  Order.mapInput(Order.number, ([, { savedAt }]: readonly [string, StoredHistory]) => savedAt),
);

const readAll = () =>
  pipe(
    readStorage(),
    Option.flatMap(Option.fromNullable),
    Option.flatMap((raw) => Schema.decodeUnknownOption(StoredHistories)(raw)),
    Option.map(Record.filter((value): value is StoredHistory => Schema.is(StoredHistory)(value))),
    Option.getOrElse(() => Record.empty<string, StoredHistory>()),
  );

export const readPreviewHistory = (tabId: string) =>
  pipe(
    Record.get(readAll(), tabId),
    Option.flatMap((stored) => Schema.decodeUnknownOption(PreviewHistory)(stored)),
  );

export interface WritePreviewHistoryOptions {
  readonly tabId: string;
  readonly history: History;
  readonly savedAt: number;
}

export const writePreviewHistory = ({ tabId, history, savedAt }: WritePreviewHistoryOptions) => {
  const kept = pipe(
    Record.toEntries(Record.remove(readAll(), tabId)),
    Array.prepend([tabId, { ...history, savedAt }] as const),
    Array.sort(NEWEST_FIRST),
    Array.take(PREVIEW_HISTORY_MAX_TABS),
  );

  writeStorage(JSON.stringify(Record.fromEntries(kept)));
};

export const clearPreviewHistories = () => {
  removeStorage();
};
