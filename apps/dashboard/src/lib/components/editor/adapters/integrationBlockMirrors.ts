import type { IntegrationBlockMirrorResult } from "@reintersect/zero";
import { integrationBlockMirrorRow as mirrorRow } from "@reintersect/tiptap/isomorphic/blockUiView";
import { wrapApollo } from "$lib/utils";

export const integrationBlockMirrorRow = (mirror: NonNullable<IntegrationBlockMirrorResult>) =>
  mirrorRow(mirror, wrapApollo(mirror.appIconKey));
