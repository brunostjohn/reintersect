import type { AuthContext } from "$lib/components/authGuard/types";
import { getContext } from "svelte";

export const AUTH_CTX_KEY = "authContext";

export const useAuthContext = () => getContext<AuthContext>(AUTH_CTX_KEY);
