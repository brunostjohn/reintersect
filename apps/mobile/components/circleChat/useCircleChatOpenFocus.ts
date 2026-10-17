import type { NativeStackNavigationProp } from "expo-router";
import type { ParamListBase } from "expo-router/react-navigation";
import { useNavigation } from "expo-router";
import { useEffect, useState } from "react";

interface CircleChatOpenFocusOptions {
  readonly armed: boolean;
}

export const useCircleChatOpenFocus = ({ armed }: CircleChatOpenFocusOptions) => {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const [arriving] = useState(armed);
  const [pushed, setPushed] = useState(arriving);
  const [request, setRequest] = useState<number | undefined>(arriving ? 1 : undefined);

  if (armed && pushed && request === undefined) setRequest(1);

  useEffect(() => {
    if (pushed) return;

    return navigation.addListener("transitionEnd", ({ data }) => {
      if (!data.closing) setPushed(true);
    });
  }, [navigation, pushed]);

  return { request: armed ? request : undefined, arriving };
};
