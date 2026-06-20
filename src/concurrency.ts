import type { BrowserSlot } from "./types.js";

export async function runParallel<T>(
  slots: BrowserSlot[],
  items: T[],
  worker: (slot: BrowserSlot, item: T, index: number) => Promise<void>,
): Promise<void> {
  let index = 0;

  async function slotWorker(slot: BrowserSlot): Promise<void> {
    while (index < items.length) {
      const i = index++;
      await worker(slot, items[i]!, i);
    }
  }

  await Promise.all(slots.map((slot) => slotWorker(slot)));
}
