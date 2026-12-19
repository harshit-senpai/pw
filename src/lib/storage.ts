import { EMPTY_WORKSPACE, type Workspace } from "./workspace";

/**
 * Saves the workspace in localStorage, one key per slice. Only slices whose value
 * changed are written, so sending a chat message re-serialises the chat, not the
 * (much larger) sources and evidence.
 */

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIX = "year-in-review:v2:";
/** The single-key format used before slices; read once and migrated. */
export const LEGACY_KEY = "year-in-review:v1";

export const SLICES = ["sources", "evidence", "evidenceStale", "analysis", "chat", "plan", "story"] as const satisfies readonly (keyof Workspace)[];

export const sliceKey = (slice: (typeof SLICES)[number]) => PREFIX + slice;

function isWorkspace(value: Partial<Workspace>): value is Workspace {
  return Array.isArray(value.sources) && Array.isArray(value.evidence) && Array.isArray(value.chat);
}

export function loadWorkspace(store: KeyValueStore): Workspace {
  try {
    const legacy = store.getItem(LEGACY_KEY);
    if (legacy) {
      const parsed = { ...EMPTY_WORKSPACE, ...(JSON.parse(legacy) as Partial<Workspace>) };
      const workspace = isWorkspace(parsed) ? pickSlices(parsed) : EMPTY_WORKSPACE;
      if (saveWorkspace(null, workspace, store)) store.removeItem(LEGACY_KEY);
      return workspace;
    }
    const loaded: Record<string, unknown> = { ...EMPTY_WORKSPACE };
    for (const slice of SLICES) {
      const raw = store.getItem(sliceKey(slice));
      if (raw !== null) loaded[slice] = JSON.parse(raw);
    }
    return isWorkspace(loaded) ? loaded : EMPTY_WORKSPACE;
  } catch {
    // Corrupt or unreadable storage: start fresh rather than crash.
    return EMPTY_WORKSPACE;
  }
}

/** Writes the slices that differ from `previous` (all of them when it is null). Returns false if storage refused. */
export function saveWorkspace(previous: Workspace | null, next: Workspace, store: KeyValueStore): boolean {
  try {
    for (const slice of SLICES) {
      if (previous && previous[slice] === next[slice]) continue;
      store.setItem(sliceKey(slice), JSON.stringify(next[slice]));
    }
    return true;
  } catch {
    // Quota exceeded or storage disabled.
    return false;
  }
}

/** Keeps only current fields, dropping ones older versions stored (such as coverage). */
function pickSlices(workspace: Workspace): Workspace {
  const out: Record<string, unknown> = { version: 1 };
  for (const slice of SLICES) out[slice] = workspace[slice];
  return out as unknown as Workspace;
}
