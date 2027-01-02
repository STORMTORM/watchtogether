export const queryKeys = {
  guestIdentity: ["guestIdentity"] as const,
  joinedRooms: ["joinedRooms"] as const,
  roomDetails: (roomId: string) => ["roomDetails", roomId] as const,
  libraryItems: ["libraryItems"] as const,
  catalogTitles: ["catalogTitles"] as const,
  catalogTitleDetails: (titleId: string) =>
    ["catalogTitleDetails", titleId] as const,
} as const;
