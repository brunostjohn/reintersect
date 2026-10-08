import { Option, Schema } from "effect";
import { useNavigation } from "expo-router";

const decodeRouteId = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

export interface RouteTarget {
  name: string;
  id: string;
}

export const useIsPreviousRoute = () => {
  const navigation = useNavigation();

  return ({ name, id }: RouteTarget) => {
    const { index, routes } = navigation.getState() ?? { index: 0, routes: [] };
    const previous = routes[index - 1];

    return (
      previous?.name === name &&
      Option.exists(decodeRouteId(previous.params), (params) => params.id === id)
    );
  };
};
