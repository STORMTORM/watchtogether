import { Text, View } from "react-native";

type BadgeTone = "accent" | "success" | "warning" | "neutral" | "danger";

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

const TONE_MAP: Record<BadgeTone, { bg: string; text: string }> = {
  accent: { bg: "bg-elevated", text: "text-primary" },
  success: { bg: "bg-[#12271F]", text: "text-[#34D399]" },
  warning: { bg: "bg-[#2B2212]", text: "text-[#FBBF24]" },
  danger: { bg: "bg-[#2A1414]", text: "text-[#F87171]" },
  neutral: { bg: "bg-elevated", text: "text-secondary" },
};

export function StatusBadge({ label, tone = "neutral" }: StatusBadgeProps) {
  const styles = TONE_MAP[tone];
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${styles.bg}`}>
      <Text className={`text-[11px] font-semibold uppercase tracking-wider ${styles.text}`}>
        {label}
      </Text>
    </View>
  );
}
