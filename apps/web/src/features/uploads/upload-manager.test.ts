import { describe, expect, it, vi } from "vitest";
import { type UploadEngine, type UploadEngineEvents, UploadManager } from "./upload-manager";

const target = { id: "f1", name: "Japon" };

function fakeFile(name: string, size: number, type = "image/jpeg"): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

/** A manager on a fake engine; `events` drives it like Uppy would, `clock` sets the time. */
function setup() {
  let events: UploadEngineEvents | undefined;
  const engine = {
    added: [] as { name: string; folderId: string; relativePath?: string | null }[],
    cancelled: [] as string[],
    duplicate: new Set<string>(),
    add(file: File, folderId: string, relativePath: string | null) {
      if (this.duplicate.has(file.name)) throw new Error("duplicate");
      this.added.push(
        relativePath ? { name: file.name, folderId, relativePath } : { name: file.name, folderId },
      );
      return `e-${relativePath ?? file.name}`;
    },
    cancel(id: string) {
      this.cancelled.push(id);
    },
  };
  const clock = { now: 0 };
  const manager = new UploadManager(
    (e) => {
      events = e;
      return Promise.resolve(engine satisfies UploadEngine);
    },
    () => clock.now,
  );
  return {
    manager,
    engine,
    clock,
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
    const manager = new UploadManager(() => {
      attempts += 1;
      return attempts === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(engine);
    });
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
