import {
  deleteInAppDownload,
  getDeviceStorageInfo,
  getDownloadsSnapshot,
  loadDownloads,
  pauseInAppDownload,
  resumeInAppDownload,
  startInAppDownload,
  subscribeDownloads,
  type LocalDownloadItem,
} from "@/services/downloadService";
import { useEffect, useState } from "react";

export function useDownloads() {
  const [downloads, setDownloads] = useState<LocalDownloadItem[]>(() =>
    getDownloadsSnapshot()
  );

  useEffect(() => {
    void loadDownloads().then((items) => {
      setDownloads([...items]);
    });
    const unsubscribe = subscribeDownloads(() => {
      setDownloads([...getDownloadsSnapshot()]);
    });
    return unsubscribe;
  }, []);

  const storage = getDeviceStorageInfo();

  return {
    downloads,
    storage,
    startDownload: startInAppDownload,
    pauseDownload: pauseInAppDownload,
    resumeDownload: resumeInAppDownload,
    deleteDownload: deleteInAppDownload,
  };
}
