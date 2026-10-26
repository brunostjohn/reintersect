import { Array } from "effect";

export const ACTIVITY_UNREAD_PRELOAD_COUNT = 8;

export const unreadPreloadRows = <Row extends { readonly unread: boolean }>(
  rows: ReadonlyArray<Row>,
) =>
  Array.take(
    Array.filter(rows, ({ unread }) => unread),
    ACTIVITY_UNREAD_PRELOAD_COUNT,
  );
