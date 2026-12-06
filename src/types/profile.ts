export interface Profile {
  id: string;
  username: string;
  created_at: string;
  last_seen_at: string;
}

export interface IdentityResult {
  guestId: string;
  username: string;
  profile: Profile;
}

export interface IdentityContextValue {
  guestId: string | null;
  username: string | null;
  isLoading: boolean;
  initializationError: string | null;
  isRegenerating: boolean;
  isUpdatingUsername: boolean;
  regenerateUsername: () => Promise<void>;
  updateUsername: (username: string) => Promise<void>;
  retryInitialization: () => Promise<void>;
}
