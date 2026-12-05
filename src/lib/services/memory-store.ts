import { buildSyntheticDataset, type SyntheticDataset } from "@/lib/seed/synthetic-data";

const globalForMemoryStore = globalThis as unknown as {
  intentFlowMemoryStore?: SyntheticDataset;
};

export function getMemoryStore(): SyntheticDataset {
  if (!globalForMemoryStore.intentFlowMemoryStore) {
    globalForMemoryStore.intentFlowMemoryStore = buildSyntheticDataset();
  }
  return globalForMemoryStore.intentFlowMemoryStore;
}

export function resetMemoryStore(): SyntheticDataset {
  globalForMemoryStore.intentFlowMemoryStore = buildSyntheticDataset();
  return globalForMemoryStore.intentFlowMemoryStore;
}
