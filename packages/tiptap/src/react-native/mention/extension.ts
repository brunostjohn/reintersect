import { Mention as MentionBase } from "#isomorphic/index.ts";
import { createReactNativeNode } from "#lib/react-native/index.ts";
import { MentionComponent } from "./component";

export const { extension: MentionExtension, nodeMapping: MentionNodeMapping } =
  createReactNativeNode(MentionBase)({
    component: MentionComponent,
  });
