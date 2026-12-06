import { queryKeys } from "@/hooks/queryKeys";
import {
  initializeIdentity,
  regenerateProfileUsername,
  touchLastSeen,
  updateProfileUsername,
} from "@/lib/identity";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { IdentityContextValue, IdentityResult } from "@/types/profile";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
} from "react";
import { AppState, type AppStateStatus } from "react-native";

const IdentityContext = createContext<IdentityContextValue | null>(null);

export function IdentityProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const identityQuery = useQuery<IdentityResult, Error>({
    queryKey: queryKeys.guestIdentity,
    queryFn: async () => {
      const result = await initializeIdentity();
      await touchLastSeen(result.guestId);
      return result;
    },
    enabled: isSupabaseConfigured,
    staleTime: Infinity,
    retry: 1,
  });

  const guestId = identityQuery.data?.guestId ?? null;
  const username = identityQuery.data?.username ?? null;
  const refetchIdentity = identityQuery.refetch;

  // Track foreground transitions to refresh profiles.last_seen_at (throttled)
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState !== "active") return;
      if (guestId) {
        void touchLastSeen(guestId);
      } else if (isSupabaseConfigured) {
        void refetchIdentity();
      }
    };

    const subscription = AppState.addEventListener(
      "change",
      handleAppStateChange
    );
    return () => subscription.remove();
  }, [guestId, refetchIdentity]);

  const regenerateMutation = useMutation({
    mutationFn: async () => {
      if (!guestId) {
        throw new Error("Identity not initialized");
      }
      return regenerateProfileUsername(guestId);
    },
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData<IdentityResult | undefined>(
        queryKeys.guestIdentity,
        (prev) =>
          prev
            ? {
                ...prev,
                username: updatedProfile.username,
                profile: updatedProfile,
              }
            : undefined
      );
    },
  });

  const updateUsernameMutation = useMutation({
    mutationFn: async (nextUsername: string) => {
      if (!guestId) {
        throw new Error("Identity not initialized");
      }
      return updateProfileUsername(guestId, nextUsername);
    },
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData<IdentityResult | undefined>(
        queryKeys.guestIdentity,
        (prev) =>
          prev
            ? {
                ...prev,
                username: updatedProfile.username,
                profile: updatedProfile,
              }
            : undefined
      );
    },
  });

  const regenerateUsername = useCallback(async () => {
    await regenerateMutation.mutateAsync();
  }, [regenerateMutation]);

  const updateUsername = useCallback(
    async (nextUsername: string) => {
      await updateUsernameMutation.mutateAsync(nextUsername);
    },
    [updateUsernameMutation]
  );

  const retryInitialization = useCallback(async () => {
    await refetchIdentity();
  }, [refetchIdentity]);

  const initializationError = !isSupabaseConfigured
    ? "Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env."
    : identityQuery.error
      ? identityQuery.error.message
      : null;

  const value: IdentityContextValue = {
    guestId,
    username,
    isLoading: isSupabaseConfigured ? identityQuery.isLoading : false,
    initializationError,
    isRegenerating: regenerateMutation.isPending,
    isUpdatingUsername: updateUsernameMutation.isPending,
    regenerateUsername,
    updateUsername,
    retryInitialization,
  };

  return createElement(IdentityContext.Provider, { value }, children);
}

export function useIdentity(): IdentityContextValue {
  const ctx = useContext(IdentityContext);
  if (!ctx) {
    throw new Error("useIdentity must be used within an IdentityProvider");
  }
  return ctx;
}
