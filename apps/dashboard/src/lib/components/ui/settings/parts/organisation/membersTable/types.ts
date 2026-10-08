export interface WorkspaceMemberDetails {
  id: string;
  role: string;
  subtitle?: string | null;
  user?: {
    firstName?: string | null;
    lastName?: string | null;
    name?: string | null;
    image?: string | null;
    email: string;
  };
}
