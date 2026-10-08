/// <reference types="@rivetkit/framework-base" />
/// <reference types="rivetkit" />

import type { Registry } from "@reintersect/backend/rivet";
import { createRivetKit } from "@rivetkit/react";
import { API_URL } from "@/lib/constants";

export const { useActor } = createRivetKit<Registry>({
  endpoint: `${API_URL}/rivet`,
  devtools: false,
});
