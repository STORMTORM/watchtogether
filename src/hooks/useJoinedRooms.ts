import { queryKeys } from "@/hooks/queryKeys";
import { useIdentity } from "@/hooks/useIdentity";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";
import { fetchJoinedRooms } from "@/services/roomService";
import type { Room } from "@/types/room";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

export function useJoinedRooms() {
  const { guestId } = useIdentity();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured || !guestId) return;

    const client = requireSupabase();
    const channel = client
      .channel(`joined-rooms:${guestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_participants",
          filter: `guest_id=eq.${guestId}`,
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.joinedRooms,
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "rooms",
        },
        (payload) => {
          const next = payload.new as Partial<Room> | undefined;
          const cached = queryClient.getQueryData<Room[]>(
            queryKeys.joinedRooms
          );
          const existing = cached?.find((r) => r.id === next?.id);
          if (!existing) return;

          if (
            next?.status !== "ended" &&
            existing.name === next?.name
          ) {
            return;
          }

          void queryClient.invalidateQueries({
            queryKey: queryKeys.joinedRooms,
          });
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [guestId, queryClient]);

  return useQuery({
    queryKey: queryKeys.joinedRooms,
    queryFn: fetchJoinedRooms,
    enabled: isSupabaseConfigured && Boolean(guestId),
  });
}
