import { Array, Option, Schema } from "effect";

export const CIRCLE_PANE_MEMORY_PREFIX = "reintersect::preferences::circle-pane";

export const CIRCLE_PANE_MEMORY_LIMIT = 50;

export const RememberedCirclePaneSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("conversation"), postId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("about") }),
);

export type RememberedCirclePane = typeof RememberedCirclePaneSchema.Type;

const RememberedCirclePanesSchema = Schema.Array(
  Schema.Struct({ teamId: Schema.String, pane: RememberedCirclePaneSchema }),
);

export type RememberedCirclePanes = typeof RememberedCirclePanesSchema.Type;

const decodeRememberedCirclePanes = Schema.decodeUnknownOption(
  Schema.parseJson(RememberedCirclePanesSchema),
);

interface CirclePaneMemoryScope {
  readonly userId: string;
  readonly orgId: string;
}

export const circlePaneMemoryKey = ({ userId, orgId }: CirclePaneMemoryScope) =>
  `${CIRCLE_PANE_MEMORY_PREFIX}::${userId}::${orgId}`;

export const rememberedPaneKey = (pane: RememberedCirclePane) =>
  pane.kind === "about" ? "about" : `conversation:${pane.postId}`;

export const rememberedPaneFor = (panes: RememberedCirclePanes, teamId: string) =>
  Option.getOrUndefined(
    Array.findFirst(panes, (entry) => entry.teamId === teamId).pipe(Option.map(({ pane }) => pane)),
  );

export const withoutRememberedPane = (panes: RememberedCirclePanes, teamId: string) =>
  Array.filter(panes, (entry) => entry.teamId !== teamId);

interface WithRememberedPaneOptions {
  readonly panes: RememberedCirclePanes;
  readonly teamId: string;
  readonly pane: RememberedCirclePane;
}

export const withRememberedPane = ({ panes, teamId, pane }: WithRememberedPaneOptions) =>
  Array.takeRight(
    Array.append(withoutRememberedPane(panes, teamId), { teamId, pane }),
    CIRCLE_PANE_MEMORY_LIMIT,
  );

const getStoredItem = Option.liftThrowable((key: string) => localStorage.getItem(key));

const setStoredItem = Option.liftThrowable((key: string, value: string) =>
  localStorage.setItem(key, value),
);

export const readRememberedCirclePanes = (key: string) =>
  getStoredItem(key).pipe(
    Option.flatMap(Option.fromNullable),
    Option.flatMap(decodeRememberedCirclePanes),
    Option.getOrElse((): RememberedCirclePanes => []),
  );

export const writeRememberedCirclePanes = (key: string, panes: RememberedCirclePanes) =>
  setStoredItem(key, JSON.stringify(panes));

interface ReadRememberedCirclePaneOptions extends CirclePaneMemoryScope {
  readonly teamId: string;
}

export const readRememberedCirclePane = ({ teamId, ...scope }: ReadRememberedCirclePaneOptions) =>
  rememberedPaneFor(readRememberedCirclePanes(circlePaneMemoryKey(scope)), teamId);
