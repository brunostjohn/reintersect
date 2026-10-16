import type { IntegrationBlockVoter } from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { Facehash, facehashInitials } from "@/components/Facehash";

const SHOWN = 3;

const FACE_CLASS = "size-[23px] overflow-hidden rounded-full border-[1.5px] border-background";

const OVERLAP = { marginLeft: -9 };

export const Facepile = ({ voters }: { readonly voters: ReadonlyArray<IntegrationBlockVoter> }) => {
  const shown = Array.take(voters, SHOWN);
  const overflow = voters.length - shown.length;

  if (shown.length === 0) return null;

  return (
    <View className="mr-2 flex-row items-center">
      {shown.map((voter, index) => (
        <View
          key={voter.memberId}
          testID={`voter-${voter.memberId}`}
          className={FACE_CLASS}
          style={index === 0 ? undefined : OVERLAP}
        >
          <Facehash id={voter.memberId} initials={facehashInitials(voter.name ?? "")} />
          {voter.imageUrl === undefined ? null : (
            <Image
              source={{ uri: voter.imageUrl }}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
            />
          )}
        </View>
      ))}
      {overflow > 0 ? (
        <View className={cn(FACE_CLASS, "items-center justify-center bg-muted")} style={OVERLAP}>
          <Text
            maxFontSizeMultiplier={1}
            className="font-medium text-[10px] text-muted-foreground leading-[12px]"
          >
            {m.integration_blocks_interactive_facepile_more({ count: overflow })}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
