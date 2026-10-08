import { TriangleAlert } from "lucide-react-native";
import { EmptyState, type EmptyStateAction } from "@/components/EmptyState";

export interface ListErrorProps {
  message: string;
  action?: EmptyStateAction;
}

export const ListError = ({ message, action }: ListErrorProps) => (
  <EmptyState icon={TriangleAlert} message={message} action={action} />
);
