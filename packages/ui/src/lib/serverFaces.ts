import { getContext, setContext } from "svelte";

const SERVER_FACES_KEY: unique symbol = Symbol.for("@reintersect/ui/server-faces");

export const provideServerFaces = () => setContext(SERVER_FACES_KEY, true);

export const useServerFaces = () => getContext<boolean | undefined>(SERVER_FACES_KEY) ?? false;
