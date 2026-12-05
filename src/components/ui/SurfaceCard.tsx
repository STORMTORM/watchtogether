import type { ReactNode } from "react";
import { View } from "react-native";

interface SurfaceCardProps {
  children: ReactNode;
  elevated?: boolean;
  className?: string;
}

export function SurfaceCard({
  children,
  elevated = false,
  className = "",
}: SurfaceCardProps) {
  return (
    <View
      className={`rounded-2xl border border-border p-4 ${
        elevated ? "bg-elevated" : "bg-surface"
      } ${className}`}
    >
      {children}
    </View>
  );
}
