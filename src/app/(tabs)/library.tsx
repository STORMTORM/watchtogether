import { AddMediaBottomSheet } from "@/components/library/AddMediaBottomSheet";
import { useLibrary } from "@/hooks/useLibrary";
import { THEME } from "@/lib/theme";
import type { LibraryItem } from "@/types/library";
import { Film, Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type GridCell =
  | { id: "__add__"; kind: "add" }
  | { id: "__spacer__"; kind: "spacer" }
  | { id: string; kind: "item"; item: LibraryItem };

export default function LibraryScreen() {
  const { items, addItem, removeItem } = useLibrary();
  const [isAddOpen, setIsAddOpen] = useState(false);

  const gridData = useMemo<GridCell[]>(() => {
    const cells: GridCell[] = [
      { id: "__add__", kind: "add" },
      ...items.map((item) => ({
        id: item.id,
        kind: "item" as const,
        item,
      })),
    ];

    if (cells.length % 2 === 1) {
      cells.push({ id: "__spacer__", kind: "spacer" });
    }

    return cells;
  }, [items]);

  const handleLongPressItem = (item: LibraryItem) => {
    Alert.alert("Remove from Library", `Remove "${item.title}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          void removeItem(item.id);
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1 }} className="bg-bg">
      <FlatList
        data={gridData}
        keyExtractor={(cell) => cell.id}
        numColumns={2}
        className="flex-1"
        columnWrapperClassName="gap-3"
        contentContainerClassName="gap-4 px-5 pb-10 pt-4"
        ListHeaderComponent={
          <View className="pb-1">
            <Text className="text-3xl font-bold tracking-tight text-primary">
              Library
            </Text>
          </View>
        }
        renderItem={({ item: cell }) => {
          if (cell.kind === "spacer") {
            return <View style={{ flex: 1 }} />;
          }

          if (cell.kind === "add") {
            return (
              <Pressable
                onPress={() => setIsAddOpen(true)}
                style={{ flex: 1 }}
                className="active:opacity-80"
              >
                <View
                  style={{ aspectRatio: 2 / 3 }}
                  className="items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface"
                >
                  <View className="h-12 w-12 items-center justify-center rounded-full bg-elevated">
                    <Plus size={22} color={THEME.primary} strokeWidth={2.2} />
                  </View>
                  <Text className="text-xs font-semibold text-secondary">
                    Add Media
                  </Text>
                </View>
              </Pressable>
            );
          }

          const { item } = cell;

          return (
            <Pressable
              onLongPress={() => handleLongPressItem(item)}
              style={{ flex: 1 }}
              className="gap-2 active:opacity-85"
            >
              <View
                style={{ aspectRatio: 2 / 3 }}
                className="items-center justify-center rounded-2xl border border-border bg-surface px-3"
              >
                <Film size={28} color={THEME.secondary} />
              </View>

              <Text
                className="px-0.5 text-sm font-semibold text-primary"
                numberOfLines={1}
              >
                {item.title}
              </Text>
            </Pressable>
          );
        }}
      />

      <AddMediaBottomSheet
        visible={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onAdd={addItem}
      />
    </SafeAreaView>
  );
}
