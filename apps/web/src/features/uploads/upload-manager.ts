import { checkUpload, isIgnoredUpload, uploadRejectionMessages } from "@prism/shared";
import { type ResumeStore, type UnfinishedUpload, uploadKey } from "./resume-store";

/**
 * State of the uploads of the session, outside React: the files sent and
 * refused, their progress, the global progress, speed and time left. The
 * transfer itself is done by an `UploadEngine` (Uppy + tus), loaded on the
 * first import so it stays out of the initial bundle.
 *
 * Resuming (US-12): a file whose connection is lost waits (`stalled`) and
 * starts again by itself when the network is back; the files of a tab closed
 * in the middle of an import are remembered (`ResumeStore`) and offered by
 * the next tab, which resumes them once the user picks them again.
 */

/** `stalled`: the connection is lost, the file resumes by itself when it comes back. */
export type UploadItemStatus = "queued" | "uploading" | "stalled" | "done" | "error" | "rejected";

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
  /** Same file into the same folder, same key: what a resume matches (`uploadKey`). */
  key: string;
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
  /** Files still waiting or being sent, those waiting for the network included. */
  pending: number;
  /** Files waiting for the network. */
  stalled: number;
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
  /** Files of an import that a closed tab left unfinished, to pick again. */
  interrupted: readonly UnfinishedUpload[];
  /** The user put the interrupted files aside for now (they come back on the next visit). */
  interruptedHidden: boolean;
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
  /** The connection is lost (or the server unreachable): the engine retries by itself. */
  onStalled: (engineId: string) => void;
}

export interface UploadEngine {
  /**
   * Starts sending `file` into `folderId` (below it at `relativePath` for a
   * file of a whole folder), resuming the upload of `key` if the server has
   * part of it; returns its id. Throws for a file already being sent there.
   */
  add: (file: File, folderId: string, relativePath: string | null, key: string) => string;
  /** Stops a transfer and drops what the server received. */
  cancel: (engineId: string) => void;
}

export type CreateUploadEngine = (events: UploadEngineEvents) => Promise<UploadEngine>;

/** Whether the browser is online, and when that changes. */
export interface NetworkStatus {
  isOnline: () => boolean;
  subscribe: (listener: (online: boolean) => void) => () => void;
}

/** The browser's `online` and `offline` events; always online outside a browser. */
export const browserNetwork: NetworkStatus = {
  isOnline: () => typeof navigator === "undefined" || navigator.onLine,
  subscribe(listener) {
    if (typeof window === "undefined") return () => undefined;
    const online = () => {
      listener(true);
    };
    const offline = () => {
      listener(false);
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  },
};

export interface UploadManagerOptions {
  now?: () => number;
  /** Remembers unfinished uploads for the next tab; none in tests by default. */
  resumeStore?: ResumeStore | null;
  network?: NetworkStatus;
  /** Asks the server to drop an upload's bytes (`DELETE` on its URL). */
  terminate?: (url: string) => void;
  /** Wall clock of the resume store (`seenAt`), distinct from the speed clock. */
  wallClock?: () => number;
}

/** What a pick of files to resume did. */
export interface ResumeResult {
  resumed: number;
  /** Picked files that match no interrupted upload: nothing was sent. */
  unmatched: number;
}
/** Speed is measured over this window. */
const SPEED_WINDOW_MS = 8_000;
/** No speed (nor time left) before this much measuring. */
const SPEED_MIN_SPAN_MS = 1_000;
/** Progress repaints at most this often. */
const PROGRESS_THROTTLE_MS = 200;
/** A tab sending files says so this often in the resume store… */
const HEARTBEAT_MS = 10_000;
/** …and its files count as left behind after this long without news (tab killed). */
const STALE_AFTER_MS = 30_000;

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
  stalled: 0,
  bytesUploaded: 0,
  bytesTotal: 0,
  fraction: 0,
  speed: null,
  remainingS: null,
};

function isActive(item: UploadItem): boolean {
  return item.status === "queued" || item.status === "uploading" || item.status === "stalled";
}

export class UploadManager {
  #items: UploadItem[] = [];
  #snapshot: UploadSnapshot = {
    items: [],
    summary: EMPTY_SUMMARY,
    interrupted: [],
    interruptedHidden: false,
  };
  #interrupted: UnfinishedUpload[] = [];
  #interruptedHidden = false;
  #heartbeat: ReturnType<typeof setInterval> | null = null;
  #recheck: ReturnType<typeof setTimeout> | null = null;
  #online: boolean;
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

  private readonly now: () => number;
  private readonly wallClock: () => number;
  private readonly resumeStore: ResumeStore | null;
  private readonly terminate: (url: string) => void;

  constructor(
    private readonly createEngine: CreateUploadEngine,
    options: UploadManagerOptions = {},
  ) {
    this.now = options.now ?? (() => performance.now());
    this.wallClock = options.wallClock ?? (() => Date.now());
    this.resumeStore = options.resumeStore ?? null;
    this.terminate = options.terminate ?? (() => undefined);
    const network = options.network ?? browserNetwork;
    this.#online = network.isOnline();
    network.subscribe((online) => {
      this.#setOnline(online);
    });
    this.#refreshInterrupted();
    this.#snapshot = { ...this.#snapshot, interrupted: this.#interrupted };
  }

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
    await this.#start(files.map((file) => ({ ...toImportFile(file), target })));
  }

  /**
   * Resumes interrupted uploads with the files the user picked again: each
   * file that matches one (same name, size and modification date) goes back
   * to its folder and path, and the server only gets the bytes it lacks.
   * Files that match none are not sent.
   */
  async resume(files: readonly (File | ImportFile)[]): Promise<ResumeResult> {
    const left = [...this.#interrupted];
    const starts: { file: File; relativePath: string | null; target: UploadTarget }[] = [];
    let unmatched = 0;
    for (const { file, relativePath } of files.map(toImportFile)) {
      const candidates = left.filter(
        (upload) =>
          upload.name === file.name &&
          upload.size === file.size &&
          upload.lastModified === file.lastModified,
      );
      const match =
        candidates.find((upload) => upload.relativePath === relativePath) ?? candidates[0];
      if (!match) {
        unmatched += 1;
        continue;
      }
      left.splice(left.indexOf(match), 1);
      starts.push({
        file,
        relativePath: match.relativePath,
        target: { id: match.folderId, name: match.folderName },
      });
    }
    await this.#start(starts);
    return { resumed: starts.length, unmatched };
  }

  /** Gives up an interrupted upload: off the list, and the server drops its bytes. */
  forget(key: string): void {
    for (const url of this.resumeStore?.remove(key) ?? []) this.terminate(url);
    this.#refreshInterrupted();
    this.#emit();
  }

  /** Puts the interrupted uploads aside until the next visit. */
  hideInterrupted(): void {
    this.#interruptedHidden = true;
    this.#emit();
  }

  /** Marks the tab's uploads as left behind: called when the page goes away. */
  leave(): void {
    this.resumeStore?.mark(this.#activeKeys(), 0);
  }

  async #start(
    files: readonly { file: File; relativePath: string | null; target: UploadTarget }[],
  ): Promise<void> {
    const accepted: { item: UploadItem; file: File; target: UploadTarget }[] = [];
    for (const { file, relativePath, target } of files) {
      if (isIgnoredUpload({ name: file.name, relativePath })) continue;
      const refused = checkUpload(file);
      const item: UploadItem = {
        id: `u${String(this.#nextId++)}`,
        key: uploadKey({
          folderId: target.id,
          name: file.name,
          relativePath,
          size: file.size,
          lastModified: file.lastModified,
        }),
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
      if (!refused) accepted.push({ item, file, target });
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
    const seenAt = this.wallClock();
    for (const { item, file, target } of accepted) {
      if (!this.#find(item.id)) continue; // cancelled while the engine loaded
      try {
        this.#engineIds.set(engine.add(file, target.id, item.relativePath, item.key), item.id);
      } catch {
        this.#fail(item.id, DUPLICATE);
        continue;
      }
      this.resumeStore?.save({
        key: item.key,
        folderId: target.id,
        folderName: target.name,
        name: item.name,
        relativePath: item.relativePath,
        size: item.size,
        lastModified: file.lastModified,
        startedAt: seenAt,
        seenAt,
      });
    }
    this.#refreshInterrupted();
    this.#emit();
  }

  /** Stops a file being sent (or waiting) and takes it off the list. */
  cancel(id: string): void {
    const item = this.#find(id);
    if (!item) return;
    const engineId = this.#engineIdOf(id);
    if (engineId !== undefined && isActive(item)) {
      this.#engineIds.delete(engineId);
      void this.#engine?.then((engine) => {
        engine.cancel(engineId);
      });
    }
    // The engine drops the bytes of a file it is sending; those of a file
    // waiting for the network are dropped through its stored upload URL.
    if (isActive(item)) {
      for (const url of this.resumeStore?.remove(item.key) ?? []) this.terminate(url);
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
        // A resume starts from what the server has: progress may jump ahead, never back.
        const delta = Math.max(0, Math.min(bytesUploaded, item.size) - item.bytesUploaded);
        this.#sent += delta;
        // Bytes flow once tus has created the upload, and the server its sub-folders.
        if (item.bytesUploaded === 0 && delta > 0) this.#announceFolders(item);
        const status = this.#online ? "uploading" : "stalled";
        this.#update(item.id, { status, bytesUploaded: item.bytesUploaded + delta });
        if (status !== item.status) this.#emit();
        else this.#emitSoon();
      },
      onSuccess: (engineId) => {
        const item = this.#byEngineId(engineId);
        if (!item) return;
        this.#sent += item.size - item.bytesUploaded;
        this.#update(item.id, { status: "done", bytesUploaded: item.size });
        this.#engineIds.delete(engineId);
        this.resumeStore?.remove(item.key);
        this.#emit();
        const nested = item.relativePath?.includes("/") ?? false;
        for (const listener of this.#uploadedListeners) listener(item.folderId, nested);
      },
      onError: (engineId, failure) => {
        const item = this.#byEngineId(engineId);
        if (!item) return;
        this.#engineIds.delete(engineId);
        this.resumeStore?.remove(item.key);
        this.#fail(item.id, failure);
        this.#emit();
      },
      onStalled: (engineId) => {
        const item = this.#byEngineId(engineId);
        if (!item || !isActive(item)) return;
        this.#update(item.id, { status: "stalled" });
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

  #setOnline(online: boolean) {
    if (online === this.#online) return;
    this.#online = online;
    // Offline: every file waits. Online: tus picks them up again (Uppy's queue
    // resumes on the `online` event), so they show as sending until told otherwise.
    this.#items = this.#items.map((item) => {
      if (!online && (item.status === "queued" || item.status === "uploading")) {
        return { ...item, status: "stalled" };
      }
      if (online && item.status === "stalled") {
        return { ...item, status: item.bytesUploaded > 0 ? "uploading" : "queued" };
      }
      return item;
    });
    this.#emit();
  }

  #activeKeys(): Set<string> {
    return new Set(this.#items.filter(isActive).map((item) => item.key));
  }

  /**
   * The interrupted uploads to offer: those of the store that no tab is
   * sending, this one or another (whose files still show signs of life).
   */
  #refreshInterrupted() {
    if (!this.resumeStore) return;
    const active = this.#activeKeys();
    const now = this.wallClock();
    const unfinished = this.resumeStore.list().filter((upload) => !active.has(upload.key));
    this.#interrupted = unfinished.filter((upload) => now - upload.seenAt >= STALE_AFTER_MS);
    if (this.#recheck !== null) clearTimeout(this.#recheck);
    this.#recheck = null;
    // Files another tab was sending: offered once it stops giving news.
    if (this.#interrupted.length < unfinished.length) {
      this.#recheck = setTimeout(() => {
        this.#recheck = null;
        this.#refreshInterrupted();
        this.#emit();
      }, STALE_AFTER_MS);
    }
  }

  /** While files are being sent, tells other tabs (and the next one) that this tab is alive. */
  #keepAlive(pending: number) {
    if (!this.resumeStore) return;
    if (pending > 0 && this.#heartbeat === null) {
      this.#heartbeat = setInterval(() => {
        this.resumeStore?.mark(this.#activeKeys(), this.wallClock());
      }, HEARTBEAT_MS);
    } else if (pending === 0 && this.#heartbeat !== null) {
      clearInterval(this.#heartbeat);
      this.#heartbeat = null;
    }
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
    const summary = this.#summarize();
    this.#keepAlive(summary.pending);
    this.#snapshot = {
      items: this.#items,
      summary,
      interrupted: this.#interrupted,
      interruptedHidden: this.#interruptedHidden,
    };
    for (const listener of this.#listeners) listener();
  }

  #summarize(): UploadSummary {
    const sent = this.#items.filter((item) => item.status !== "rejected");
    const pending = sent.filter(isActive);
    const stalled = pending.filter((item) => item.status === "stalled").length;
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
      pending.length > stalled && first && span >= SPEED_MIN_SPAN_MS
        ? ((this.#sent - first.sent) * 1000) / span
        : null;
    const left = pending.reduce((sum, item) => sum + item.size - item.bytesUploaded, 0);
    if (pending.length === 0) this.#samples = [];

    return {
      total: sent.length,
      done: sent.filter((item) => item.status === "done").length,
      failed: sent.filter((item) => item.status === "error").length,
      pending: pending.length,
      stalled,
      bytesUploaded,
      bytesTotal,
      fraction: bytesTotal > 0 ? bytesUploaded / bytesTotal : 0,
      speed,
      remainingS: speed !== null && speed > 0 ? left / speed : null,
    };
  }
}
