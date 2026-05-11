import { Mention as MentionBase } from "@/isomorphic";
import { createReactNativeNode } from "@/lib/react-native";
import { MentionComponent } from "./component";

export const { extension: MentionExtension, nodeMapping: MentionNodeMapping } =
  createReactNativeNode(MentionBase)({
    component: MentionComponent,
  });
