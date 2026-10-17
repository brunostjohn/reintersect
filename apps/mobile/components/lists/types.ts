export type CardEdge = "only" | "first" | "middle" | "last";

export interface KeyedListItem {
  readonly key: string;
  readonly kind: string;
}

export interface CardSection<R> {
  readonly key: string;
  readonly header?: string;
  readonly footer?: string;
  readonly rows: ReadonlyArray<R>;
}

export type CardSectionItem<R> =
  | {
      readonly kind: "header";
      readonly key: string;
      readonly title: string;
      readonly first: boolean;
    }
  | { readonly kind: "gap"; readonly key: string; readonly first: boolean }
  | { readonly kind: "row"; readonly key: string; readonly row: R; readonly edge: CardEdge }
  | { readonly kind: "footer"; readonly key: string; readonly text: string };

export interface CardSectionItemsOptions<R> {
  readonly sections: ReadonlyArray<CardSection<R>>;
  readonly rowKey: (row: R) => string;
}
