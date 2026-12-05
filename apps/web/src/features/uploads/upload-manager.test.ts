import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryStorage } from "./memory-storage.testing";
import { ResumeStore, uploadKey } from "./resume-store";
import {
  type NetworkStatus,
  type UploadEngine,
  type UploadEngineEvents,
  UploadManager,
} from "./upload-manager";

const ENDPOINT = "http://localhost/api/uploads";

const target = { id: "f1", name: "Japon" };

function fakeFile(name: string, size: number, type = "image/jpeg", lastModified = 1000): File {
  const file = new File(["x"], name, { type, lastModified });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

/** A network whose state the test sets. */
function fakeNetwork() {
  const listeners = new Set<(online: boolean) => void>();
  const network = {
    online: true,
    isOnline: () => network.online,
    subscribe(listener: (online: boolean) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(online: boolean) {
      network.online = online;
      for (const listener of listeners) listener(online);
    },
  };
  return network satisfies NetworkStatus;
}

/**
 * A manager on a fake engine; `events` drives it like Uppy would, `clock`
 * sets the time, `storage` is the tab's `localStorage` (shared by `nextTab()`).
 */
function setup(storage = new MemoryStorage()) {
  let events: UploadEngineEvents | undefined;
  const engine = {
    added: [] as { name: string; folderId: string; relativePath?: string | null }[],
    cancelled: [] as string[],
    duplicate: new Set<string>(),
    keys: [] as string[],
    add(file: File, folderId: string, relativePath: string | null, key: string) {
      if (this.duplicate.has(file.name)) throw new Error("duplicate");
      this.added.push(
        relativePath ? { name: file.name, folderId, relativePath } : { name: file.name, folderId },
      );
      this.keys.push(key);
      return `e-${relativePath ?? file.name}`;
    },
    cancel(id: string) {
      this.cancelled.push(id);
    },
  };
  const clock = { now: 0, wall: 1_000_000 };
  const network = fakeNetwork();
  const terminated: string[] = [];
  const resumeStore = new ResumeStore(
    storage,
    () => ENDPOINT,
    () => clock.wall,
  );
  const manager = new UploadManager(
    (e) => {
      events = e;
      return Promise.resolve(engine satisfies UploadEngine);
    },
    {
      now: () => clock.now,
      wallClock: () => clock.wall,
      network,
      resumeStore,
      terminate: (url) => terminated.push(url),
    },
  );
  return {
    manager,
    engine,
    clock,
    network,
    storage,
    resumeStore,
    terminated,
    get events() {
      if (!events) throw new Error("engine not created");
      return events;
    },
  };
}

describe("UploadManager", () => {
  it("sends accepted files and lists refused ones with their reason", async () => {
    const { manager, engine } = setup();
    await manager.add(
      [
        fakeFile("a.jpg", 100),
        fakeFile("notes.pdf", 100, "application/pdf"),
        fakeFile("film.mov", 11 * 1024 ** 3, "video/quicktime"),
        fakeFile("vide.png", 0, "image/png"),
      ],
      target,
    );
    expect(engine.added).toEqual([{ name: "a.jpg", folderId: "f1" }]);
    const { items, summary } = manager.getSnapshot();
    expect(items.map((item) => [item.name, item.status, item.error])).toEqual([
      ["a.jpg", "queued", null],
      ["notes.pdf", "rejected", "Format refusé"],
      ["film.mov", "rejected", "Trop volumineux"],
      ["vide.png", "rejected", "Fichier vide"],
    ]);
    expect(summary).toMatchObject({ total: 1, pending: 1, done: 0, bytesTotal: 100 });
  });

  it("tracks progress, then success, and tells the folder", async () => {
    const t = setup();
    const uploaded = vi.fn();
    t.manager.onUploaded(uploaded);
    await t.manager.add([fakeFile("a.jpg", 100), fakeFile("b.jpg", 300)], target);

    t.events.onProgress("e-a.jpg", 50);
    t.events.onSuccess("e-a.jpg");
    const { items, summary } = t.manager.getSnapshot();
    expect(items[0]).toMatchObject({ status: "done", bytesUploaded: 100 });
    expect(summary).toMatchObject({ done: 1, total: 2, pending: 1, bytesUploaded: 100 });
    expect(summary.fraction).toBeCloseTo(0.25);
    expect(uploaded).toHaveBeenCalledWith("f1", false);
  });

  it("measures the speed and the time left over the last seconds", async () => {
    const t = setup();
    await t.manager.add([fakeFile("b.jpg", 10_000_000)], target);
    expect(t.manager.getSnapshot().summary.speed).toBeNull();
    t.clock.now = 2000;
    t.events.onProgress("e-b.jpg", 4_000_000);
    // Progress repaints are throttled.
    await vi.waitFor(() => {
      expect(t.manager.getSnapshot().summary.speed).toBe(2_000_000);
    });
    expect(t.manager.getSnapshot().summary.remainingS).toBe(3);
    // Nothing left to send: no speed.
    t.events.onSuccess("e-b.jpg");
    expect(t.manager.getSnapshot().summary.speed).toBeNull();
  });

  it("shows a failure on its file and keeps the others going", async () => {
    const t = setup();
    await t.manager.add([fakeFile("a.jpg", 100), fakeFile("b.jpg", 100)], target);
    t.events.onError("e-a.jpg", { short: "Format refusé", long: "Pas ce format." });
    const { items, summary } = t.manager.getSnapshot();
    expect(items[0]).toMatchObject({
      status: "error",
      error: "Format refusé",
      errorDetail: "Pas ce format.",
    });
    expect(summary).toMatchObject({ failed: 1, pending: 1, bytesTotal: 100 });
  });

  it("cancels a file: the engine stops it and it leaves the list", async () => {
    const t = setup();
    await t.manager.add([fakeFile("a.jpg", 100), fakeFile("b.jpg", 100)], target);
    const first = t.manager.getSnapshot().items[0];
    t.manager.cancel(first?.id ?? "");
    await vi.waitFor(() => {
      expect(t.engine.cancelled).toEqual(["e-a.jpg"]);
    });
    expect(t.manager.getSnapshot().items.map((item) => item.name)).toEqual(["b.jpg"]);
    // Late events of the cancelled file change nothing.
    t.events.onSuccess("e-a.jpg");
    expect(t.manager.getSnapshot().summary.done).toBe(0);
  });

  it("refuses the same file twice in a folder while it is being sent", async () => {
    const t = setup();
    t.engine.duplicate.add("a.jpg");
    await t.manager.add([fakeFile("a.jpg", 100)], target);
    expect(t.manager.getSnapshot().items[0]).toMatchObject({
      status: "error",
      error: "Déjà en cours",
    });
  });

  it("clears the list only once nothing is left to send", async () => {
    const t = setup();
    await t.manager.add([fakeFile("a.jpg", 100), fakeFile("x.pdf", 1, "application/pdf")], target);
    t.manager.clear();
    expect(t.manager.getSnapshot().items).toHaveLength(2);
    t.events.onSuccess("e-a.jpg");
    t.manager.clear();
    expect(t.manager.getSnapshot().items).toHaveLength(0);
  });

  it("fails the files when the engine cannot load, and retries on the next import", async () => {
    let attempts = 0;
    const engine: UploadEngine = { add: () => "e", cancel: () => undefined };
    const manager = new UploadManager(
      () => {
        attempts += 1;
        return attempts === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(engine);
      },
      { network: fakeNetwork() },
    );
    await manager.add([fakeFile("a.jpg", 100)], target);
    expect(manager.getSnapshot().items[0]?.status).toBe("error");
    await manager.add([fakeFile("b.jpg", 100)], target);
    expect(manager.getSnapshot().items[1]?.status).toBe("queued");
  });

  it("sends the files of a whole folder with their path, and skips hidden and system files", async () => {
    const t = setup();
    const inFolder = (relativePath: string, size = 10) => ({
      file: fakeFile(relativePath.split("/").at(-1) ?? "", size),
      relativePath,
    });
    await t.manager.add(
      [
        inFolder("Voyage/a.jpg"),
        inFolder("Voyage/.DS_Store"),
        inFolder("Voyage/Japon/Thumbs.db"),
        inFolder("Voyage/Japon/desktop.ini"),
        inFolder("Voyage/Japon/._b.jpg"),
        inFolder("Voyage/.git/c.jpg"),
        inFolder("Voyage/Japon/b.jpg"),
        fakeFile("seul.jpg", 10),
      ],
      target,
    );
    expect(t.engine.added).toEqual([
      { name: "a.jpg", folderId: "f1", relativePath: "Voyage/a.jpg" },
      { name: "b.jpg", folderId: "f1", relativePath: "Voyage/Japon/b.jpg" },
      { name: "seul.jpg", folderId: "f1" },
    ]);
    expect(t.manager.getSnapshot().items.map((item) => item.relativePath)).toEqual([
      "Voyage/a.jpg",
      "Voyage/Japon/b.jpg",
      null,
    ]);
  });

  it("takes the path the folder picker gives (webkitRelativePath)", async () => {
    const t = setup();
    const file = fakeFile("a.jpg", 10);
    Object.defineProperty(file, "webkitRelativePath", { value: "Voyage/Japon/a.jpg" });
    await t.manager.add([file], target);
    expect(t.engine.added[0]?.relativePath).toBe("Voyage/Japon/a.jpg");
  });

  it("tells once per new sub-folder when it exists, and when its files land", async () => {
    const t = setup();
    const created = vi.fn();
    const uploaded = vi.fn();
    t.manager.onFoldersCreated(created);
    t.manager.onUploaded(uploaded);
    await t.manager.add(
      [
        { file: fakeFile("a.jpg", 10), relativePath: "Voyage/a.jpg" },
        { file: fakeFile("b.jpg", 10), relativePath: "Voyage/b.jpg" },
        { file: fakeFile("c.jpg", 10), relativePath: "Voyage/Japon/c.jpg" },
      ],
      target,
    );
    t.events.onProgress("e-Voyage/a.jpg", 0);
    expect(created).not.toHaveBeenCalled();
    t.events.onProgress("e-Voyage/a.jpg", 5);
    t.events.onProgress("e-Voyage/b.jpg", 5);
    t.events.onProgress("e-Voyage/a.jpg", 8);
    expect(created).toHaveBeenCalledTimes(1);
    t.events.onProgress("e-Voyage/Japon/c.jpg", 5);
    expect(created).toHaveBeenCalledTimes(2);
    expect(created).toHaveBeenCalledWith("f1");
    t.events.onSuccess("e-Voyage/a.jpg");
    expect(uploaded).toHaveBeenCalledWith("f1", true);
  });
});

describe("UploadManager, when the connection is lost (US-12)", () => {
  it("shows the files as waiting while offline, and sending again once online", async () => {
    const t = setup();
    await t.manager.add([fakeFile("a.jpg", 100), fakeFile("b.jpg", 100)], target);
    t.events.onProgress("e-a.jpg", 40);
    t.network.set(false);
    let snapshot = t.manager.getSnapshot();
    expect(snapshot.items.map((item) => item.status)).toEqual(["stalled", "stalled"]);
    expect(snapshot.summary).toMatchObject({ pending: 2, stalled: 2, speed: null });
    expect(snapshot.items[0]?.bytesUploaded).toBe(40);

    t.network.set(true);
    snapshot = t.manager.getSnapshot();
    expect(snapshot.items.map((item) => item.status)).toEqual(["uploading", "queued"]);
  });

  it("waits on a file the engine could not reach the server for, until it sends again", async () => {
    const t = setup();
    await t.manager.add([fakeFile("a.jpg", 100)], target);
    t.events.onProgress("e-a.jpg", 30);
    t.events.onStalled("e-a.jpg");
    expect(t.manager.getSnapshot().items[0]?.status).toBe("stalled");
    expect(t.manager.getSnapshot().summary.stalled).toBe(1);
    // The resume starts from what the server has: progress goes on from 30.
    t.events.onProgress("e-a.jpg", 60);
    expect(t.manager.getSnapshot().items[0]).toMatchObject({
      status: "uploading",
      bytesUploaded: 60,
    });
    t.events.onSuccess("e-a.jpg");
    expect(t.manager.getSnapshot().items[0]?.status).toBe("done");
  });
});

describe("UploadManager, after the tab was closed (US-12)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("remembers the files being sent, and forgets them once sent, failed or cancelled", async () => {
    const t = setup();
    await t.manager.add(
      [fakeFile("a.jpg", 100), fakeFile("b.jpg", 100), fakeFile("c.jpg", 100)],
      target,
    );
    expect(t.resumeStore.list().map((upload) => upload.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(t.resumeStore.list()[0]).toMatchObject({
      key: uploadKey({
        folderId: "f1",
        name: "a.jpg",
        relativePath: null,
        size: 100,
        lastModified: 1000,
      }),
      folderId: "f1",
      folderName: "Japon",
      size: 100,
      lastModified: 1000,
    });
    expect(t.engine.keys[0]).toBe(t.resumeStore.list()[0]?.key);

    t.events.onSuccess("e-a.jpg");
    t.events.onError("e-b.jpg", { short: "Échec", long: "Non." });
    t.manager.cancel(t.manager.getSnapshot().items[2]?.id ?? "");
    expect(t.resumeStore.list()).toEqual([]);
  });

  it("offers the next tab the files a closed tab left unfinished", async () => {
    const first = setup();
    await first.manager.add([fakeFile("a.jpg", 100), fakeFile("b.jpg", 200)], target);
    first.events.onSuccess("e-a.jpg");
    first.manager.leave(); // pagehide

    const next = setup(first.storage);
    const { interrupted, items } = next.manager.getSnapshot();
    expect(items).toEqual([]);
    expect(interrupted.map((upload) => [upload.name, upload.folderName])).toEqual([
      ["b.jpg", "Japon"],
    ]);
  });

  it("does not offer files another open tab is still sending, until it stops giving news", async () => {
    vi.useFakeTimers();
    const first = setup();
    await first.manager.add([fakeFile("b.jpg", 200)], target);

    const other = setup(first.storage);
    expect(other.manager.getSnapshot().interrupted).toEqual([]);

    // The first tab is killed without a pagehide: no news for 30 s.
    other.clock.wall += 31_000;
    vi.advanceTimersByTime(31_000);
    expect(other.manager.getSnapshot().interrupted.map((upload) => upload.name)).toEqual(["b.jpg"]);
  });

  it("resumes the files picked again into their folder and path, and ignores the others", async () => {
    const first = setup();
    const photo = fakeFile("a.jpg", 100, "image/jpeg", 42);
    await first.manager.add([{ file: photo, relativePath: "Voyage/Kyoto/a.jpg" }], target);
    first.manager.leave();

    const next = setup(first.storage);
    const result = await next.manager.resume([
      fakeFile("a.jpg", 100, "image/jpeg", 42),
      fakeFile("a.jpg", 100, "image/jpeg", 43), // same name, another file
      fakeFile("autre.jpg", 100),
    ]);
    expect(result).toEqual({ resumed: 1, unmatched: 2 });
    expect(next.engine.added).toEqual([
      { name: "a.jpg", folderId: "f1", relativePath: "Voyage/Kyoto/a.jpg" },
    ]);
    // Same key, hence the same tus fingerprint: tus resumes the upload.
    expect(next.engine.keys).toEqual(first.engine.keys);
    expect(next.manager.getSnapshot().interrupted).toEqual([]);
    expect(next.manager.getSnapshot().items[0]).toMatchObject({
      folderId: "f1",
      relativePath: "Voyage/Kyoto/a.jpg",
      status: "queued",
    });
  });

  it("forgets an interrupted upload and has the server drop its bytes", async () => {
    const first = setup();
    await first.manager.add([fakeFile("a.jpg", 100)], target);
    const key = first.engine.keys[0] ?? "";
    // What tus stored when the upload was created.
    first.storage.setItem(
      `tus::tus-${key}-${ENDPOINT}::123`,
      JSON.stringify({ size: 100, uploadUrl: `${ENDPOINT}/abc` }),
    );
    first.manager.leave();

    const next = setup(first.storage);
    next.manager.forget(key);
    expect(next.terminated).toEqual([`${ENDPOINT}/abc`]);
    expect(next.manager.getSnapshot().interrupted).toEqual([]);
    expect(next.storage.length).toBe(0);
  });

  it("has the server drop the bytes of a waiting file that is cancelled", async () => {
    const t = setup();
    await t.manager.add([fakeFile("a.jpg", 100)], target);
    const key = t.engine.keys[0] ?? "";
    t.storage.setItem(
      `tus::tus-${key}-${ENDPOINT}::1`,
      JSON.stringify({ size: 100, uploadUrl: `${ENDPOINT}/abc` }),
    );
    t.events.onStalled("e-a.jpg");
    t.manager.cancel(t.manager.getSnapshot().items[0]?.id ?? "");
    expect(t.terminated).toEqual([`${ENDPOINT}/abc`]);
  });

  it("can put the interrupted uploads aside until the next visit", async () => {
    const first = setup();
    await first.manager.add([fakeFile("a.jpg", 100)], target);
    first.manager.leave();
    const next = setup(first.storage);
    next.manager.hideInterrupted();
    expect(next.manager.getSnapshot()).toMatchObject({ interruptedHidden: true });
    expect(next.manager.getSnapshot().interrupted).toHaveLength(1);
    expect(setup(first.storage).manager.getSnapshot().interruptedHidden).toBe(false);
  });
});
