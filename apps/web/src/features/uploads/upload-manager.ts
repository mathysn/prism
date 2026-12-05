import { checkUpload, isIgnoredUpload, uploadRejectionMessages } from "@prism/shared";

/**
 * State of the uploads of the session, outside React: the files sent and
 * refused, their progress, the global progress, speed and time left. The
 * transfer itself is done by an `UploadEngine` (Uppy + tus), loaded on the
 * first import so it stays out of the initial bundle.
 */

export type UploadItemStatus = "queued" | "uploading" | "done" | "error" | "rejected";

/**
 * A file to import. `relativePath` places a file of a whole folder below the
 * target (`Japon/Kyoto/IMG_0001.jpg`, file name last); null for a lone file.
 */
export interface ImportFile {
  file: File;
  relativePath: string | null;
}

/** A picked or dropped file, with the path the folder picker gave it (`webkitRelativePath`). */
function toImportFile(entry: File | ImportFile): ImportFile {
  if (!(entry instanceof File)) return entry;
  return { file: entry, relativePath: entry.webkitRelativePath || null };
}

export interface UploadItem {
  id: string;
  name: string;
  /** Path below the target for a file of a whole folder, null for a lone file. */
  relativePath: string | null;
  size: number;
  folderId: string;
  status: UploadItemStatus;
  bytesUploaded: number;
  /** Short status of a refused or failed file ("Format refusé"), null otherwise. */
  error: string | null;
  /** The sentence behind it, for the tooltip and screen readers. */
  errorDetail: string | null;
  /** Local preview of a photo the browser can show, null for the others. */
  previewUrl: string | null;
}

export interface UploadSummary {
  /** Files sent or being sent (refused ones excluded). */
  total: number;
  done: number;
  failed: number;
  /** Files still waiting or being sent. */
  pending: number;
  bytesUploaded: number;
  bytesTotal: number;
  /** 0 to 1 over the bytes of the files sent or being sent. */
  fraction: number;
  /** Bytes per second over the last seconds, null until measurable. */
  speed: number | null;
  /** Seconds left at the current speed, null when unknown. */
  remainingS: number | null;
}

export interface UploadSnapshot {
  items: readonly UploadItem[];
  summary: UploadSummary;
}

export interface UploadTarget {
  id: string;
  name: string;
}

/** Why a file failed, as the panel shows it. */
export interface UploadFailure {
  short: string;
  long: string;
}

export interface UploadEngineEvents {
  onProgress: (engineId: string, bytesUploaded: number) => void;
  onSuccess: (engineId: string) => void;
  onError: (engineId: string, failure: UploadFailure) => void;
}

export interface UploadEngine {
  /**
   * Starts sending `file` into `folderId` (below it at `relativePath` for a
   * file of a whole folder); returns its id. Throws for a file already being sent there.
   */
  add: (file: File, folderId: string, relativePath: string | null) => string;
  /** Stops a transfer and drops what the server received. */
  cancel: (engineId: string) => void;
}

export type CreateUploadEngine = (events: UploadEngineEvents) => Promise<UploadEngine>;

/** Speed is measured over this window. */
const SPEED_WINDOW_MS = 8_000;
/** No speed (nor time left) before this much measuring. */
const SPEED_MIN_SPAN_MS = 1_000;
/** Progress repaints at most this often. */
const PROGRESS_THROTTLE_MS = 200;

const PREVIEWABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const DUPLICATE: UploadFailure = {
  short: "Déjà en cours",
  long: "Ce fichier est déjà en cours d'envoi dans ce dossier.",
};

const ENGINE_UNAVAILABLE: UploadFailure = {
  short: "Échec",
  long: "L'import n'a pas pu démarrer. Recharge la page et réessaie.",
};

function previewUrlOf(file: File): string | null {
  if (!PREVIEWABLE.has(file.type) || typeof URL.createObjectURL !== "function") return null;
  return URL.createObjectURL(file);
}

function revoke(item: UploadItem) {
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
}

const EMPTY_SUMMARY: UploadSummary = {
  total: 0,
  done: 0,
  failed: 0,
  pending: 0,
  bytesUploaded: 0,
  bytesTotal: 0,
  fraction: 0,
  speed: null,
  remainingS: null,
};

export class UploadManager {
  #items: UploadItem[] = [];
  #snapshot: UploadSnapshot = { items: [], summary: EMPTY_SUMMARY };
  #listeners = new Set<() => void>();
  #uploadedListeners = new Set<(folderId: string, nested: boolean) => void>();
  #folderListeners = new Set<(folderId: string) => void>();
  /** Sub-folders already announced, as `folderId/relative/dir`. */
  #announcedFolders = new Set<string>();
  #engine: Promise<UploadEngine> | null = null;
  #engineIds = new Map<string, string>();
  #nextId = 0;
  /** Bytes sent since the start, never decreasing: the speed is measured on it. */
  #sent = 0;
  #samples: { at: number; sent: number }[] = [];
  #pendingEmit: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly createEngine: CreateUploadEngine,
    private readonly now: () => number = () => performance.now(),
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  getSnapshot = (): UploadSnapshot => this.#snapshot;

  /**
   * Called with the target folder each time a file is fully sent; `nested`
   * when the file went to a sub-folder of it (file of a whole folder).
   */
  onUploaded(listener: (folderId: string, nested: boolean) => void): () => void {
    this.#uploadedListeners.add(listener);
    return () => {
      this.#uploadedListeners.delete(listener);
    };
  }

  /**
   * Called with the target folder when a file of a whole folder starts
   * being sent: the server has created its sub-folders by then.
   */
  onFoldersCreated(listener: (folderId: string) => void): () => void {
    this.#folderListeners.add(listener);
    return () => {
      this.#folderListeners.delete(listener);
    };
  }

  /**
   * Imports `files` into `target`, the files of a whole folder below it at
   * their relative path. Hidden and system files (`.DS_Store`, `Thumbs.db`…)
   * are skipped without a word; refused files (format, size, empty) show in
   * the panel with the reason and are never sent.
   */
  async add(files: readonly (File | ImportFile)[], target: UploadTarget): Promise<void> {
    const accepted: { item: UploadItem; file: File }[] = [];
    for (const { file, relativePath } of files.map(toImportFile)) {
      if (isIgnoredUpload({ name: file.name, relativePath })) continue;
      const refused = checkUpload(file);
      const item: UploadItem = {
        id: `u${String(this.#nextId++)}`,
        name: file.name,
        relativePath,
        size: file.size,
        folderId: target.id,
        status: refused ? "rejected" : "queued",
        bytesUploaded: 0,
        error: refused ? uploadRejectionMessages[refused].short : null,
        errorDetail: refused ? uploadRejectionMessages[refused].long : null,
        previewUrl: refused ? null : previewUrlOf(file),
      };
      this.#items.push(item);
      if (!refused) accepted.push({ item, file });
    }
    this.#emit();
    if (accepted.length === 0) return;

    let engine: UploadEngine;
    try {
      engine = await this.#getEngine();
    } catch {
      for (const { item } of accepted) this.#fail(item.id, ENGINE_UNAVAILABLE);
      this.#emit();
      return;
    }
    for (const { item, file } of accepted) {
      if (!this.#find(item.id)) continue; // cancelled while the engine loaded
      try {
        this.#engineIds.set(engine.add(file, target.id, item.relativePath), item.id);
      } catch {
        this.#fail(item.id, DUPLICATE);
      }
    }
    this.#emit();
  }

  /** Stops a file being sent (or waiting) and takes it off the list. */
  cancel(id: string): void {
    const item = this.#find(id);
    if (!item) return;
    const engineId = this.#engineIdOf(id);
    if (engineId !== undefined && (item.status === "queued" || item.status === "uploading")) {
      this.#engineIds.delete(engineId);
      void this.#engine?.then((engine) => {
        engine.cancel(engineId);
      });
    }
    this.#remove(id);
  }

  /** Takes a refused or failed file off the list. */
  dismiss(id: string): void {
    this.#remove(id);
  }

  /** Empties the list once nothing is left to send. */
  clear(): void {
    if (this.#snapshot.summary.pending > 0) return;
    for (const item of this.#items) revoke(item);
    this.#items = [];
    this.#engineIds.clear();
    this.#announcedFolders.clear();
    this.#samples = [];
    this.#emit();
  }

  #getEngine(): Promise<UploadEngine> {
    this.#engine ??= this.createEngine({
      onProgress: (engineId, bytesUploaded) => {
        const item = this.#byEngineId(engineId);
        if (!item || item.status === "done") return;
        const delta = Math.max(0, Math.min(bytesUploaded, item.size) - item.bytesUploaded);
        this.#sent += delta;
        // Bytes flow once tus has created the upload, and the server its sub-folders.
        if (item.bytesUploaded === 0 && delta > 0) this.#announceFolders(item);
        this.#update(item.id, {
          status: "uploading",
          bytesUploaded: item.bytesUploaded + delta,
        });
        this.#emitSoon();
      },
      onSuccess: (engineId) => {
        const item = this.#byEngineId(engineId);
        if (!item) return;
        this.#sent += item.size - item.bytesUploaded;
        this.#update(item.id, { status: "done", bytesUploaded: item.size });
        this.#engineIds.delete(engineId);
        this.#emit();
        const nested = item.relativePath?.includes("/") ?? false;
        for (const listener of this.#uploadedListeners) listener(item.folderId, nested);
      },
      onError: (engineId, failure) => {
        const item = this.#byEngineId(engineId);
        if (!item) return;
        this.#engineIds.delete(engineId);
        this.#fail(item.id, failure);
        this.#emit();
      },
    });
    // A failed load can be retried by the next import.
    this.#engine.catch(() => {
      this.#engine = null;
    });
    return this.#engine;
  }

  /** Tells once per sub-folder that a file of a whole folder made it exist. */
  #announceFolders(item: UploadItem) {
    const slash = item.relativePath?.lastIndexOf("/") ?? -1;
    if (slash <= 0 || !item.relativePath) return;
    const key = `${item.folderId}/${item.relativePath.slice(0, slash)}`;
    if (this.#announcedFolders.has(key)) return;
    this.#announcedFolders.add(key);
    for (const listener of this.#folderListeners) listener(item.folderId);
  }

  #find(id: string): UploadItem | undefined {
    return this.#items.find((item) => item.id === id);
  }

  #engineIdOf(id: string): string | undefined {
    for (const [engineId, itemId] of this.#engineIds) if (itemId === id) return engineId;
    return undefined;
  }

  #byEngineId(engineId: string): UploadItem | undefined {
    const id = this.#engineIds.get(engineId);
    return id === undefined ? undefined : this.#find(id);
  }

  #update(id: string, patch: Partial<UploadItem>) {
    this.#items = this.#items.map((item) => (item.id === id ? { ...item, ...patch } : item));
  }

  #fail(id: string, failure: UploadFailure) {
    const item = this.#find(id);
    if (item) revoke(item);
    this.#update(id, {
      status: "error",
      error: failure.short,
      errorDetail: failure.long,
      previewUrl: null,
    });
  }

  #remove(id: string) {
    const item = this.#find(id);
    if (!item) return;
    revoke(item);
    this.#items = this.#items.filter((other) => other.id !== id);
    this.#emit();
  }

  #emitSoon() {
    this.#pendingEmit ??= setTimeout(() => {
      this.#emit();
    }, PROGRESS_THROTTLE_MS);
  }

  #emit() {
    if (this.#pendingEmit !== null) {
      clearTimeout(this.#pendingEmit);
      this.#pendingEmit = null;
    }
    this.#snapshot = { items: this.#items, summary: this.#summarize() };
    for (const listener of this.#listeners) listener();
  }

  #summarize(): UploadSummary {
    const sent = this.#items.filter((item) => item.status !== "rejected");
    const pending = sent.filter((item) => item.status === "queued" || item.status === "uploading");
    const bytesTotal = sent
      .filter((item) => item.status !== "error")
      .reduce((sum, item) => sum + item.size, 0);
    const bytesUploaded = sent
      .filter((item) => item.status !== "error")
      .reduce((sum, item) => sum + item.bytesUploaded, 0);

    const at = this.now();
    this.#samples.push({ at, sent: this.#sent });
    while (this.#samples.length > 2 && (this.#samples[0]?.at ?? at) < at - SPEED_WINDOW_MS) {
      this.#samples.shift();
    }
    const first = this.#samples[0];
    const span = first ? at - first.at : 0;
    const speed =
      pending.length > 0 && first && span >= SPEED_MIN_SPAN_MS
        ? ((this.#sent - first.sent) * 1000) / span
        : null;
    const left = pending.reduce((sum, item) => sum + item.size - item.bytesUploaded, 0);
    if (pending.length === 0) this.#samples = [];

    return {
      total: sent.length,
      done: sent.filter((item) => item.status === "done").length,
      failed: sent.filter((item) => item.status === "error").length,
      pending: pending.length,
      bytesUploaded,
      bytesTotal,
      fraction: bytesTotal > 0 ? bytesUploaded / bytesTotal : 0,
      speed,
      remainingS: speed !== null && speed > 0 ? left / speed : null,
    };
  }
}
