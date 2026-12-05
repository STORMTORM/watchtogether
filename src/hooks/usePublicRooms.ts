import { queryKeys } from "@/hooks/queryKeys";
import { useIdentity } from "@/hooks/useIdentity";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { fetchPublicRooms } from "@/services/roomService";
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
        { event: "*", schema: "public", table: "rooms" },
        () => {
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
