import { queryKeys } from "@/hooks/queryKeys";
import { useIdentity } from "@/hooks/useIdentity";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { fetchPublicRooms } from "@/services/roomService";
import type { Room } from "@/types/room";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

export function usePublicRooms() {
  const { guestId } = useIdentity();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured || !guestId || !supabase) {
      return;
    }

    const client = supabase;
    const channel = client
      .channel("public-rooms-feed")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rooms",
          filter: "is_public=eq.true",
        },
        (payload) => {
          if (payload.eventType === "UPDATE") {
            const next = payload.new as Partial<Room> | undefined;
            const cached = queryClient.getQueryData<Room[]>(
              queryKeys.publicRooms
            );
            const existing = cached?.find((r) => r.id === next?.id);
            if (
              existing &&
              next?.status !== "ended" &&
              existing.name === next?.name &&
              existing.empty_grace_until === (next?.empty_grace_until ?? null)
            ) {
              // Ignore pure playback_position / playback_status updates
              return;
            }
          }

          void queryClient.invalidateQueries({
            queryKey: queryKeys.publicRooms,
          });
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [guestId, queryClient]);

  return useQuery({
    queryKey: queryKeys.publicRooms,
    queryFn: fetchPublicRooms,
    enabled: isSupabaseConfigured && Boolean(guestId),
  });
}
