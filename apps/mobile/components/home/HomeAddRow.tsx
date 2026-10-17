import { Plus } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";

export interface HomeAddRowProps {
  label: string;
  onPress: () => void;
  testID: string;
}

export const HomeAddRow = ({ label, onPress, testID }: HomeAddRowProps) => (
  <ListRow
    testID={testID}
    title={label}
    tone="label"
    leading={<Icon icon={Plus} size={18} tone="label" />}
    onPress={onPress}
  />
);
