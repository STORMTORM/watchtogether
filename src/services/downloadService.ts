import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { Directory, DownloadTask, File, Paths } from "expo-file-system";

const DOWNLOADS_STORAGE_KEY = "@watchtogether/downloads_v1";

export type LocalDownloadStatus =
  | "downloading"
  | "paused"
  | "completed"
  | "error";

export interface LocalDownloadItem {
  id: string;
  title: string;
  sourceUrl: string;
  localUri: string;
  status: LocalDownloadStatus;
  progress: number; // 0..1
  bytesWritten: number;
  totalBytes: number;
  etaSeconds?: number | null;
  errorMessage?: string;
  createdAt: string;
}

type Listener = () => void;

const listeners = new Set<Listener>();
const activeTasks = new Map<string, DownloadTask>();
let itemsCache: LocalDownloadItem[] = [];
let loaded = false;

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

async function persist() {
  await AsyncStorage.setItem(
    DOWNLOADS_STORAGE_KEY,
    JSON.stringify(itemsCache)
  ).catch(() => {});
}

function getVideosDirectory(): Directory {
  const dir = new Directory(Paths.document, "videos");
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function sanitizeFilename(title: string, id: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const shortId = id.slice(0, 8);
  return `${slug || "video"}-${shortId}.mp4`;
}

/**
 * Converts Google Drive share links into direct-download URLs.
 * Non-Drive direct video URLs are returned unchanged.
 */
export function resolveDirectDownloadUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (fileMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${fileMatch[1]}&export=download&confirm=t`;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname.includes("drive.google.com") &&
      parsed.searchParams.get("id")
    ) {
      const id = parsed.searchParams.get("id")!;
      return `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
    }
  } catch {
    // Keep original URL if URL parsing fails
  }

  return trimmed;
}

/**
 * Performs a lightweight 512-byte range request to verify that a Google Drive
 * (or direct video) URL is publicly accessible without login.
 */
export async function verifyPublicVideoUrl(
  rawUrl: string
): Promise<{ ok: boolean; reason?: string }> {
  const directUrl = resolveDirectDownloadUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(directUrl, {
      method: "GET",
      headers: { Range: "bytes=0-511" },
      signal: controller.signal,
    });

    const finalUrl = (response.url ?? "").toLowerCase();
    if (
      finalUrl.includes("accounts.google.com") ||
      finalUrl.includes("servicelogin")
    ) {
      return {
        ok: false,
        reason:
          "This Google Drive link is private. Share it as 'Anyone with the link'.",
      };
    }

    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 404
    ) {
      return {
        ok: false,
        reason:
          "File is private or not found. Set Google Drive sharing to 'Anyone with the link'.",
      };
    }

    if (!response.ok && response.status !== 206) {
      return {
        ok: false,
        reason: `Link could not be reached (HTTP ${response.status}).`,
      };
    }

    const contentType =
      response.headers.get("content-type")?.toLowerCase() ?? "";
    const contentDisposition =
      response.headers.get("content-disposition")?.toLowerCase() ?? "";

    if (contentType.includes("text/html")) {
      const snippet = (await response.text()).toLowerCase();
      if (
        snippet.includes("you need access") ||
        snippet.includes("request access") ||
        snippet.includes("sign in") ||
        snippet.includes("servicelogin")
      ) {
        return {
          ok: false,
          reason:
            "This Google Drive link is private. Share it as 'Anyone with the link'.",
        };
      }

      if (!contentDisposition.includes("attachment")) {
        return {
          ok: false,
          reason:
            "This link returned a webpage instead of a downloadable video.",
        };
      }
    }

    return { ok: true };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        reason: "Timed out checking the link. Check your connection.",
      };
    }
    return {
      ok: false,
      reason:
        err instanceof Error ? err.message : "Could not verify the Drive link.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadDownloads(): Promise<LocalDownloadItem[]> {
  if (loaded) return itemsCache;
  loaded = true;

  const raw = await AsyncStorage.getItem(DOWNLOADS_STORAGE_KEY);
  if (!raw) {
    itemsCache = [];
    return itemsCache;
  }

  try {
    const parsed = JSON.parse(raw) as LocalDownloadItem[];
    if (!Array.isArray(parsed)) {
      itemsCache = [];
      return itemsCache;
    }

    // Any previously active download that was interrupted by app kill is marked paused/error
    itemsCache = parsed.map((item) => {
      if (item.status === "completed") {
        const exists = new File(item.localUri).exists;
        return exists
          ? item
          : {
              ...item,
              status: "error" as const,
              errorMessage: "Local file missing",
            };
      }
      if (item.status === "downloading") {
        const file = new File(item.localUri);
        const size = file.exists ? (file.size ?? 0) : 0;
        if (item.totalBytes > 0 && size >= item.totalBytes) {
          return {
            ...item,
            status: "completed" as const,
            progress: 1,
            bytesWritten: size,
            totalBytes: size,
            etaSeconds: null,
          };
        }
        return {
          ...item,
          status: "paused" as const,
          bytesWritten: size,
          progress:
            item.totalBytes > 0
              ? Math.min(1, Math.max(0, size / item.totalBytes))
              : 0,
          etaSeconds: null,
        };
      }
      return item;
    });
    await persist();
  } catch {
    itemsCache = [];
  }

  return itemsCache;
}

export function getDownloadsSnapshot(): LocalDownloadItem[] {
  return itemsCache;
}

export function subscribeDownloads(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function updateItem(id: string, patch: Partial<LocalDownloadItem>) {
  itemsCache = itemsCache.map((item) =>
    item.id === id ? { ...item, ...patch } : item
  );
  notify();
}

export function findLocalDownload(
  title: string,
  sourceUrl: string
): LocalDownloadItem | undefined {
  return itemsCache.find(
    (item) =>
      item.sourceUrl === sourceUrl.trim() ||
      item.title.toLowerCase() === title.trim().toLowerCase()
  );
}

export async function startInAppDownload(input: {
  title: string;
  driveUrl: string;
}): Promise<LocalDownloadItem> {
  await loadDownloads();

  const existing = findLocalDownload(input.title, input.driveUrl);
  if (existing && existing.status === "completed") {
    const file = new File(existing.localUri);
    if (file.exists) return existing;
  }
  if (existing && existing.status === "downloading") {
    return existing;
  }

  const id = existing?.id ?? Crypto.randomUUID();
  const dir = getVideosDirectory();
  const destFile = new File(dir, sanitizeFilename(input.title, id));
  const directUrl = resolveDirectDownloadUrl(input.driveUrl);

  const newItem: LocalDownloadItem = {
    id,
    title: input.title.trim(),
    sourceUrl: input.driveUrl.trim(),
    localUri: destFile.uri,
    status: "downloading",
    progress: 0,
    bytesWritten: 0,
    totalBytes: 0,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };

  itemsCache = [newItem, ...itemsCache.filter((i) => i.id !== id)];
  notify();
  await persist();

  if (destFile.exists) {
    destFile.delete();
  }

  let lastNotifyMs = 0;
  let lastSampleMs = Date.now();
  let lastSampleBytes = 0;
  let smoothedBps = 0;

  const task = new DownloadTask(directUrl, destFile, {
    sessionType: "background",
    onProgress: (data) => {
      const now = Date.now();
      const total = data.totalBytes;
      const progress =
        total > 0
          ? Math.min(1, Math.max(0, data.bytesWritten / total))
          : 0;

      const dtSec = (now - lastSampleMs) / 1000;
      if (dtSec >= 0.4) {
        const deltaBytes = Math.max(0, data.bytesWritten - lastSampleBytes);
        const instantBps = deltaBytes / dtSec;
        if (instantBps > 0) {
          smoothedBps =
            smoothedBps > 0
              ? 0.3 * instantBps + 0.7 * smoothedBps
              : instantBps;
        }
        lastSampleMs = now;
        lastSampleBytes = data.bytesWritten;
      }

      if (now - lastNotifyMs > 300 || progress >= 1) {
        lastNotifyMs = now;
        const etaSeconds =
          total > 0 && smoothedBps > 0 && data.bytesWritten < total
            ? Math.max(1, Math.ceil((total - data.bytesWritten) / smoothedBps))
            : null;
        updateItem(id, {
          bytesWritten: data.bytesWritten,
          totalBytes: total > 0 ? total : 0,
          progress,
          etaSeconds,
        });
      }
    },
  });

  activeTasks.set(id, task);

  void task
    .downloadAsync()
    .then(async (downloadedFile) => {
      activeTasks.delete(id);
      if (!downloadedFile) {
        // Paused
        updateItem(id, { status: "paused" });
        await persist();
        return;
      }

      // Guard against Google Drive returning an HTML permission/login page
      const size = downloadedFile.size ?? 0;
      if (size < 32 * 1024) {
        const preview = await downloadedFile.text().catch(() => "");
        if (
          preview.trimStart().startsWith("<!DOCTYPE") ||
          preview.trimStart().startsWith("<html")
        ) {
          downloadedFile.delete();
          updateItem(id, {
            status: "error",
            errorMessage:
              "Drive link is private or returned a webpage. Share as 'Anyone with the link'.",
          });
          await persist();
          return;
        }
      }

      updateItem(id, {
        status: "completed",
        progress: 1,
        bytesWritten: size,
        totalBytes: size,
        localUri: downloadedFile.uri,
        etaSeconds: null,
        errorMessage: undefined,
      });
      await persist();
    })
    .catch(async (err) => {
      activeTasks.delete(id);
      updateItem(id, {
        status: "error",
        errorMessage:
          err instanceof Error ? err.message : "Download failed",
      });
      await persist();
    });

  return newItem;
}

export async function pauseInAppDownload(id: string): Promise<void> {
  const task = activeTasks.get(id);
  if (task) {
    await task.pauseAsync().catch(() => {});
  }
  updateItem(id, { status: "paused" });
  await persist();
}

export async function resumeInAppDownload(id: string): Promise<void> {
  const item = itemsCache.find((i) => i.id === id);
  if (!item) return;

  const task = activeTasks.get(id);
  if (task) {
    updateItem(id, { status: "downloading", errorMessage: undefined });
    void task
      .resumeAsync()
      .then(async (file) => {
        activeTasks.delete(id);
        if (!file) {
          updateItem(id, { status: "paused" });
          await persist();
          return;
        }
        const size = file.size ?? 0;
        updateItem(id, {
          status: "completed",
          progress: 1,
          bytesWritten: size,
          totalBytes: size,
          localUri: file.uri,
        });
        await persist();
      })
      .catch(async (err) => {
        activeTasks.delete(id);
        updateItem(id, {
          status: "error",
          errorMessage:
            err instanceof Error ? err.message : "Resume failed",
        });
        await persist();
      });
    return;
  }

  // Task not in memory (e.g., after app restart): restart download cleanly
  await startInAppDownload({ title: item.title, driveUrl: item.sourceUrl });
}

export async function deleteInAppDownload(id: string): Promise<void> {
  const task = activeTasks.get(id);
  if (task) {
    task.cancel();
    activeTasks.delete(id);
  }

  const item = itemsCache.find((i) => i.id === id);
  if (item) {
    try {
      const file = new File(item.localUri);
      if (file.exists) {
        file.delete();
      }
    } catch {
      // Ignore missing file errors
    }
  }

  itemsCache = itemsCache.filter((i) => i.id !== id);
  notify();
  await persist();
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatEta(seconds?: number | null): string | null {
  if (!seconds || seconds <= 0) return null;
  if (seconds < 60) return `~${seconds}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return `~${mins}m ${secs}s left`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `~${hrs}h ${remMins}m left`;
}

export function getDeviceStorageInfo(): {
  usedByAppBytes: number;
  availableBytes: number;
} {
  const usedByAppBytes = itemsCache.reduce(
    (sum, item) =>
      sum + (item.status === "completed" ? item.totalBytes || item.bytesWritten : item.bytesWritten),
    0
  );
  return {
    usedByAppBytes,
    availableBytes: Paths.availableDiskSpace ?? 0,
  };
}
