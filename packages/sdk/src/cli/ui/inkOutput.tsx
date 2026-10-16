/** @jsxImportSource react */
import type { Palette } from "./palette";
import type { LogStreamState, TaskListState } from "./screens";
import type { CliOutputShape, TaskView } from "./types";
import { Effect, Exit, Option } from "effect";
import { inkRenderer, makeLiveStore } from "./ink";
import { inkDevPanel } from "./inkDevPanel";
import {
  FindingsScreen,
  LoginScreen,
  LogStreamScreen,
  Message,
  ReportScreen,
  SignedInScreen,
  TableScreen,
  TaskListScreen,
} from "./screens";

const patchTask =
  (id: string, change: Partial<TaskView>) =>
  (state: TaskListState): TaskListState => ({
    ...state,
    tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
  });

export const inkOutput = (palette: Palette): CliOutputShape => {
  const ink = inkRenderer(palette);

  return {
    mode: "ink",
    message: (text, tone = "info") => ink.renderOnce(<Message text={text} tone={tone} />),
    login: (prompt, awaiting) =>
      ink.renderWhile(<LoginScreen prompt={prompt} phase="waiting" />, awaiting, (exit) =>
        Option.some(
          <LoginScreen prompt={prompt} phase={Exit.isSuccess(exit) ? "approved" : "stopped"} />,
        ),
      ),
    signedIn: (summary) => ink.renderOnce(<SignedInScreen {...summary} />),
    tasks: (spec, run) =>
      Effect.scoped(
        Effect.gen(function* () {
          const store = yield* makeLiveStore<TaskListState>({
            title: spec.title,
            tasks: spec.tasks.map((task) => ({ ...task, state: "pending" })),
          });

          yield* ink.mountLive(store, TaskListScreen);

          return yield* run({
            run: (id, effect, detail) =>
              store.update(patchTask(id, { state: "running" })).pipe(
                Effect.zipRight(effect),
                Effect.tap((value) =>
                  store.update(patchTask(id, { state: "done", detail: detail?.(value) })),
                ),
                Effect.tapErrorCause(() => store.update(patchTask(id, { state: "failed" }))),
              ),
            skip: (id, detail) => store.update(patchTask(id, { state: "skipped", detail })),
          });
        }),
      ),
    report: (report) => ink.renderOnce(<ReportScreen {...report} />),
    table: (table) => ink.renderOnce(<TableScreen {...table} />),
    logs: Effect.gen(function* () {
      const store = yield* makeLiveStore<LogStreamState>({ entries: [], following: false });

      yield* ink.mountLive(store, LogStreamScreen);

      return {
        push: (entries) =>
          store.update((state) => ({ ...state, entries: [...state.entries, ...entries] })),
        follow: store.update((state) => ({ ...state, following: true })),
      };
    }),
    dev: inkDevPanel(ink),
    findings: (report) => ink.renderOnce(<FindingsScreen {...report} />),
    failure: (text) => ink.renderOnce(<Message text={text} tone="error" />),
  };
};
