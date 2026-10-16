/** @jsxImportSource react */
import type { ReactNode } from "react";
import type { Palette } from "./palette";
import { Atom, Registry, RegistryContext } from "@effect-atom/atom-react";
import { Effect, type Exit, Option } from "effect";
import { type Instance, render } from "ink";
import { Themed } from "./themed";

export interface InkView {
  readonly rerender: (node: ReactNode) => Effect.Effect<void>;
}

export interface LiveStore<A> {
  readonly registry: Registry.Registry;
  readonly atom: Atom.Writable<A>;
  readonly update: (f: (current: A) => A) => Effect.Effect<void>;
  readonly get: Effect.Effect<A>;
}

const RENDER_OPTIONS = { exitOnCtrlC: false } as const;

const unmount = (instance: Instance) =>
  Effect.tryPromise(async () => {
    await instance.waitUntilRenderFlush();
    instance.unmount();
    await instance.waitUntilExit();
  }).pipe(Effect.ignore);

export const makeLiveStore = <A,>(initial: A) =>
  Effect.acquireRelease(
    Effect.sync(() => ({
      registry: Registry.make(),
      atom: Atom.keepAlive(Atom.make<A>(initial)),
    })),
    ({ registry }) => Effect.sync(() => registry.dispose()),
  ).pipe(
    Effect.map(
      ({ registry, atom }): LiveStore<A> => ({
        registry,
        atom,
        update: (f) => Effect.sync(() => registry.update(atom, f)),
        get: Effect.sync(() => registry.get(atom)),
      }),
    ),
  );

export const inkRenderer = (palette: Palette) => {
  const themed = (node: ReactNode) => <Themed palette={palette}>{node}</Themed>;
  const mountInk = (node: ReactNode) =>
    Effect.acquireRelease(
      Effect.sync(() => render(themed(node), RENDER_OPTIONS)),
      unmount,
    );
  const mountView = (node: ReactNode) =>
    mountInk(node).pipe(
      Effect.map(
        (instance): InkView => ({
          rerender: (next) => Effect.sync(() => instance.rerender(themed(next))),
        }),
      ),
    );

  return {
    renderOnce: (node: ReactNode) => Effect.scoped(Effect.asVoid(mountInk(node))),
    renderWhile: <A, E, R>(
      node: ReactNode,
      effect: Effect.Effect<A, E, R>,
      settled: (exit: Exit.Exit<A, E>) => Option.Option<ReactNode> = () => Option.none(),
    ) =>
      Effect.scoped(
        Effect.gen(function* () {
          const view = yield* mountView(node);

          const exit = yield* Effect.exit(effect);

          yield* Option.match(settled(exit), { onNone: () => Effect.void, onSome: view.rerender });

          return yield* exit;
        }),
      ),
    mountLive: <A,>(
      store: LiveStore<A>,
      Screen: (props: { readonly atom: Atom.Atom<A> }) => ReactNode,
    ) =>
      mountView(
        <RegistryContext.Provider value={store.registry}>
          <Screen atom={store.atom} />
        </RegistryContext.Provider>,
      ),
  };
};

export type InkRenderer = ReturnType<typeof inkRenderer>;
