import { AddMediaBottomSheet } from "@/components/library/AddMediaBottomSheet";
import { useCatalogTitles } from "@/hooks/useCatalog";
import { useLibrary } from "@/hooks/useLibrary";
import { THEME } from "@/lib/theme";
import type { CatalogTitle } from "@/types/catalog";
import type { LibraryItem } from "@/types/library";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Film, Plus, Trash2 } from "lucide-react-native";
import { useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type GridCell =
  | { id: "__add__"; kind: "add" }
  | { id: "__spacer__"; kind: "spacer" }
  | { id: string; kind: "catalog"; item: CatalogTitle }
  | { id: string; kind: "local"; item: LibraryItem };

export default function LibraryScreen() {
  const { items, addItem, removeItem } = useLibrary();
  const {
    data: catalogTitles = [],
    isRefetching,
    refetch,
  } = useCatalogTitles();
  const [isAddOpen, setIsAddOpen] = useState(false);

  const gridData = useMemo<GridCell[]>(() => {
    const cells: GridCell[] = [
      { id: "__add__", kind: "add" },
      ...catalogTitles.map((item) => ({
        id: `catalog:${item.id}`,
        kind: "catalog" as const,
        item,
      })),
      ...items.map((item) => ({
        id: `local:${item.id}`,
        kind: "local" as const,
        item,
      })),
    ];

    if (cells.length % 2 === 1) {
      cells.push({ id: "__spacer__", kind: "spacer" });
    }

    return cells;
  }, [catalogTitles, items]);

  const confirmRemoveLocal = (item: LibraryItem) => {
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
      <View className="bg-bg px-5 pb-3 pt-4">
        <Text className="text-3xl font-bold tracking-tight text-primary">
          Library
        </Text>
      </View>

      <FlatList
        data={gridData}
        keyExtractor={(cell) => cell.id}
        numColumns={2}
        className="flex-1"
        columnWrapperClassName="gap-3"
        contentContainerClassName="gap-4 px-5 pb-10 pt-2"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
            }}
            tintColor={THEME.secondary}
          />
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
                className="gap-2 active:opacity-80"
              >
                <View
                  style={{ aspectRatio: 2 / 3 }}
                  className="items-center justify-center rounded-2xl border border-dashed border-border bg-surface"
                >
                  <View className="h-12 w-12 items-center justify-center rounded-full bg-elevated">
                    <Plus size={22} color={THEME.primary} strokeWidth={2.2} />
                  </View>
                </View>

                <View className="gap-0.5 px-0.5">
                  <Text
                    className="text-sm font-semibold text-primary"
                    numberOfLines={1}
                  >
                    Add Media
                  </Text>
                  <Text className="text-[11px] text-secondary">Video</Text>
                </View>
              </Pressable>
            );
          }

          if (cell.kind === "catalog") {
            const { item } = cell;
            return (
              <Pressable
                onPress={() => router.push(`/library/${item.id}`)}
                style={{ flex: 1 }}
                className="gap-2 active:opacity-85"
              >
                <View
                  style={{ aspectRatio: 2 / 3 }}
                  className="overflow-hidden rounded-2xl border border-border bg-surface"
                >
                  {item.poster_url ? (
                    <Image
                      source={{ uri: item.poster_url }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                      transition={180}
                    />
                  ) : (
                    <View className="flex-1 items-center justify-center px-3">
                      <Film size={28} color={THEME.secondary} />
                    </View>
                  )}
                </View>

                <View className="gap-0.5 px-0.5">
                  <Text
                    className="text-sm font-semibold text-primary"
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text className="text-[11px] text-secondary">
                    {item.type === "series" ? "Series" : "Movie"}
                    {item.year ? ` · ${item.year}` : ""}
                  </Text>
                </View>
              </Pressable>
            );
          }

          const { item } = cell;
          return (
            <Pressable
              onLongPress={() => confirmRemoveLocal(item)}
              style={{ flex: 1 }}
              className="gap-2 active:opacity-85"
            >
              <View
                style={{ aspectRatio: 2 / 3 }}
                className="relative items-center justify-center rounded-2xl border border-border bg-surface px-3"
              >
                <Film size={28} color={THEME.secondary} />
                <Pressable
                  onPress={() => confirmRemoveLocal(item)}
                  hitSlop={8}
                  accessibilityLabel={`Delete ${item.title}`}
                  style={{
                    backgroundColor: "rgba(0, 0, 0, 0.55)",
                    borderColor: "rgba(255, 255, 255, 0.12)",
                    borderWidth: 0.5,
                  }}
                  className="absolute right-2 top-2 h-8 w-8 items-center justify-center rounded-full active:opacity-75"
                >
                  <Trash2 size={14} color="#F87171" />
                </Pressable>
              </View>

              <View className="gap-0.5 px-0.5">
                <Text
                  className="text-sm font-semibold text-primary"
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text className="text-[11px] text-secondary">Video</Text>
              </View>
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
