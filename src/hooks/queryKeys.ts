export const queryKeys = {
  guestIdentity: ["guestIdentity"] as const,
  publicRooms: ["publicRooms"] as const,
  joinedRooms: ["joinedRooms"] as const,
  roomDetails: (roomId: string) => ["roomDetails", roomId] as const,
  libraryItems: ["libraryItems"] as const,
} as const;
