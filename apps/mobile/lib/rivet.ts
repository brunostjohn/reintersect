/// <reference types="@rivetkit/framework-base" />
/// <reference types="rivetkit" />

import type { Registry } from "@reintersect/backend/rivet";
import { API_URL } from "@lib/constants";
import { createRivetKit } from "@rivetkit/react";

export const { useActor } = createRivetKit<Registry>({
  endpoint: `${API_URL}/rivet`,
  devtools: false,
});
