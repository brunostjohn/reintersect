// Requires Svelte 5 and runes enabled

import type { Client, ExtractActorsFromRegistry } from "rivetkit/client";
import {
  type ActorOptions,
  type ActorsStateDerived,
  type AnyActorRegistry,
  type CreateRivetKitOptions,
  createRivetKit as createVanillaRivetKit,
} from "@rivetkit/framework-base";
import { useStore } from "@tanstack/svelte-store";

export { createClient } from "rivetkit/client";

/**
 * `useActor`'s reactive state plus the event subscription hook. Spelled with
 * exported names only so declaration emit stays portable (TS2742) across pnpm
 * store layouts.
 */
type UseActorState<
  Registry extends AnyActorRegistry,
  ActorName extends keyof ExtractActorsFromRegistry<Registry>,
> = Readonly<ActorsStateDerived<Registry, ActorName>["state"]> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  useEvent: (eventName: string, handler: (...args: any[]) => void) => void;
};

/**
 * Creates a RivetKit instance for Svelte 5 using runes.
 * @param client - The RivetKit client
 * @param opts - Optional configuration
 */
export function createRivetKit<Registry extends AnyActorRegistry>(
  client: Client<Registry>,
  opts: CreateRivetKitOptions<Registry> = {},
): {
  useActor: <ActorName extends keyof ExtractActorsFromRegistry<Registry>>(
    opts: ActorOptions<Registry, ActorName>,
  ) => UseActorState<Registry, ActorName>;
} {
  const { getOrCreateActor } = createVanillaRivetKit<Registry, ExtractActorsFromRegistry<Registry>>(
    client,
    opts,
  );

  /**
   * Hook to connect to a actor and retrieve its state. Using this hook with the same options
   * will return the same actor instance. This simplifies passing around the actor state in your components.
   * It also provides a method to listen for events emitted by the actor.
   * @param opts - Options for the actor, including its name, key, and parameters.
   * @returns An object containing the actor's state and a method to listen for events.
   */
  function useActor<ActorName extends keyof ExtractActorsFromRegistry<Registry>>(
    opts: ActorOptions<Registry, ActorName>,
  ) {
    const actor = $derived(getOrCreateActor<ActorName>(opts));
    const { mount, state } = $derived(actor);

    // Mount the actor and handle cleanup
    $effect.pre(() => {
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      opts;

      return mount();
    });

    // Use TanStack Svelte store to get reactive state
    const actorState = useStore(state) || {};

    /**
     * Hook to listen for events emitted by the actor.
     * This hook allows you to subscribe to specific events emitted by the actor and execute a handler function
     * when the event occurs.
     * It uses the `$effect` rune to set up the event listener when the actor connection is established.
     * It cleans up the listener when the component unmounts or when the actor connection changes.
     * @param eventName The name of the event to listen for.
     * @param handler The function to call when the event is emitted.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const useEvent = (eventName: string, handler: (...args: any[]) => void) => {
      $effect(() => {
        // track dependency so that the effect is re-run when the actor connection changes
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions
        actorState.current?.connStatus;
        if (!actorState.current.connection) return;
        return actorState.current.connection.on(eventName, handler);
      });
    };

    return {
      get hash() {
        return actorState.current.hash;
      },
      get handle() {
        return actorState.current.handle;
      },
      get connection() {
        return actorState.current.connection;
      },
      get isConnected() {
        return actorState.current.isConnected;
      },
      get connStatus() {
        return actorState.current.connStatus;
      },
      get error() {
        return actorState.current.error;
      },
      get opts() {
        return actorState.current.opts;
      },
      useEvent,
    } satisfies typeof actorState.current & {
      useEvent: typeof useEvent;
    };
  }

  return {
    useActor,
  };
}
