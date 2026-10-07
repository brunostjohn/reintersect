export interface ChatEventRoute {
  readonly op: "insert" | "update" | "delete";
  readonly objectKind: "post" | "reply";
  readonly sourceRowId: string;
  readonly sourceRootId: string;
}
