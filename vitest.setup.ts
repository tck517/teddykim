import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Capture real setImmediate at module load so vi.useFakeTimers() in individual
// tests cannot stall the event-loop yield below.
const realSetImmediate = globalThis.setImmediate;

afterEach(async () => {
  cleanup();
  // Yield one event-loop turn so Vitest's birpc IPC (onTaskUpdate) drains
  // between consecutive synchronous spawnSync shell-script tests.
  if (typeof realSetImmediate === "function") {
    await new Promise<void>((resolve) => {
      realSetImmediate(resolve);
    });
  }
});
