import { describe, expect, it } from "vitest";
import { LEGACY_KEY, loadWorkspace, saveWorkspace, sliceKey, type KeyValueStore } from "../storage";
import { EMPTY_WORKSPACE, reducer } from "../workspace";
import { analysedWorkspace } from "./fixtures";

/** In-memory localStorage that records writes. */
function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: string[] = [];
  const store: KeyValueStore = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      writes.push(k);
      data.set(k, v);
    },
    removeItem: (k) => void data.delete(k),
  };
  return { store, data, writes };
}

describe("workspace storage", () => {
  it("round-trips a workspace", () => {
    const { store } = memoryStore();
    const ws = analysedWorkspace();
    expect(saveWorkspace(null, ws, store)).toBe(true);
    expect(loadWorkspace(store)).toEqual(ws);
  });

  it("writes only the slices that changed", () => {
    const { store, writes } = memoryStore();
    const before = analysedWorkspace();
    saveWorkspace(null, before, store);
    writes.length = 0;

    const after = reducer(before, { type: "addChat", message: { id: "m2", role: "user", content: "q" } });
    saveWorkspace(before, after, store);
    expect(writes).toEqual([sliceKey("chat")]);
  });

  it("starts empty when nothing is stored or the data is corrupt", () => {
    expect(loadWorkspace(memoryStore().store)).toEqual(EMPTY_WORKSPACE);
    expect(loadWorkspace(memoryStore({ [sliceKey("evidence")]: "{nope" }).store)).toBe(EMPTY_WORKSPACE);
    expect(loadWorkspace(memoryStore({ [sliceKey("evidence")]: '"not a list"' }).store)).toBe(EMPTY_WORKSPACE);
  });

  it("migrates the old single-key format once, dropping fields that are now derived", () => {
    const old = { ...analysedWorkspace(), coverage: { months: [], undated: 0, total: 1 } };
    const { store, data } = memoryStore({ [LEGACY_KEY]: JSON.stringify(old) });
    const loaded = loadWorkspace(store);
    expect(loaded.evidence).toEqual(old.evidence);
    expect("coverage" in loaded).toBe(false);
    expect(data.has(LEGACY_KEY)).toBe(false);
    expect(loadWorkspace(store)).toEqual(loaded);
  });

  it("reports failure instead of throwing when storage is full", () => {
    const store: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
      removeItem: () => {},
    };
    expect(saveWorkspace(null, analysedWorkspace(), store)).toBe(false);
  });
});
