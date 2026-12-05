import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import type { LibraryItem } from "@/types/library";

const LIBRARY_STORAGE_KEY = "@watchtogether/library_items_v1";

export async function getLibraryItems(): Promise<LibraryItem[]> {
  const raw = await AsyncStorage.getItem(LIBRARY_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LibraryItem[]) : [];
  } catch {
    return [];
  }
}

export async function addLibraryItem(input: {
  title: string;
  driveUrl: string;
}): Promise<LibraryItem> {
  const current = await getLibraryItems();
  const nextItem: LibraryItem = {
    id: Crypto.randomUUID(),
    title: input.title.trim(),
    driveUrl: input.driveUrl.trim(),
    createdAt: new Date().toISOString(),
  };
  const updated = [nextItem, ...current];
  await AsyncStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(updated));
  return nextItem;
}

export async function removeLibraryItem(id: string): Promise<void> {
  const current = await getLibraryItems();
  const updated = current.filter((item) => item.id !== id);
  await AsyncStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(updated));
}
