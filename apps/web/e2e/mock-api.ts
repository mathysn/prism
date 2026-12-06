import { crc32, deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";

export const user = { id: "u1", name: "Mathys Nourry", email: "mathys@exemple.fr" };
export const password = "un mot de passe solide";

/** Demo tree of the mocked API, siblings already in natural name order. */
export const tree = {
  root: { id: "00000000-0000-4000-8000-000000000000", name: "Dossiers", parent: null, media: 0 },
  deux: { id: "00000000-0000-4000-8000-000000000002", name: "2", parent: "root", media: 12 },
  dix: { id: "00000000-0000-4000-8000-000000000010", name: "10", parent: "root", media: 0 },
  famille: {
    id: "00000000-0000-4000-8000-0000000000fa",
    name: "Famille",
    parent: "root",
    media: 3,
  },
  vacances: {
    id: "00000000-0000-4000-8000-0000000000a0",
    name: "Vacances",
    parent: "root",
    media: 0,
  },
  annee: { id: "00000000-0000-4000-8000-0000000000a1", name: "2025", parent: "vacances", media: 0 },
  japon: {
    id: "00000000-0000-4000-8000-0000000000a2",
    name: "Japon, printemps des cerisiers",
    parent: "annee",
    media: 248,
  },
  kyoto: { id: "00000000-0000-4000-8000-0000000000a3", name: "Kyoto", parent: "japon", media: 86 },
  osaka: {
    id: "00000000-0000-4000-8000-0000000000a4",
    name: "Osaka et la baie",
    parent: "japon",
    media: 0,
  },
} as const;

type FolderKey = keyof typeof tree;
const folderKeys = Object.keys(tree) as FolderKey[];
const at = "2026-12-02T10:00:00.000Z";

/** Media counts set by `mockApi({ mediaCounts })` for the test running now. */
let mediaCountOverrides: Partial<Record<FolderKey, number>> = {};
let thumbsOrigin: string | undefined;

function mediaCountOf(key: FolderKey): number {
  return mediaCountOverrides[key] ?? tree[key].media;
}

/** Address of the mocked S3: thumbnails are served by a route of the page. */
export const MOCK_S3 = "http://localhost:5173/mock-s3";

/** A plain 8 × 8 PNG of one color (the thumbnails of the mocked S3). */
function pngOf(red: number, green: number, blue: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(8, 0);
  header.writeUInt32BE(8, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.from([0, ...Array.from({ length: 8 }, () => [red, green, blue]).flat()]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: 8 }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function summary(key: FolderKey) {
  const node = tree[key];
  return {
    id: node.id,
    parentId: node.parent ? tree[node.parent].id : null,
    name: node.name,
    createdAt: at,
    updatedAt: at,
    childCount: folderKeys.filter((other) => tree[other].parent === key).length,
    mediaCount: mediaCountOf(key),
  };
}

/** Body of GET /folders/:id for a folder of the demo tree. */
export function folderDetail(key: FolderKey) {
  const breadcrumb = [];
  for (let current: FolderKey | null = key; current; current = tree[current].parent) {
    breadcrumb.unshift({ id: tree[current].id, name: tree[current].name });
  }
  return {
    folder: summary(key),
    breadcrumb,
    children: folderKeys.filter((other) => tree[other].parent === key).map(summary),
  };
}

export interface MockApiOptions {
  /** Start with a session cookie. */
  signedIn?: boolean;
  /** Every sign-in answers 429. */
  rateLimited?: boolean;
  /** GET /me answers 503 until `setApiDown(false)`. */
  apiDown?: boolean;
  /** POST /folders waits this long before answering (to see the optimistic card). */
  createDelayMs?: number;
  /** PATCH /folders/:id waits this long before answering (to see the optimistic name). */
  renameDelayMs?: number;
  /** tus PATCH requests wait for `releaseUploads()` (to see and cancel uploads in progress). */
  holdUploads?: boolean;
  /**
   * The connection of tus PATCH requests is cut once half of each file has
   * arrived (the server keeps that half), until `setCutUploads(false)`.
   */
  cutUploads?: boolean;
  /** Media of folders of the tree, instead of their demo count (a grid of 10 000). */
  mediaCounts?: Partial<Record<FolderKey, number>>;
  /**
   * Origin of a real HTTP server for the thumbnails (one URL per media), not
   * Playwright's routing: for the performance measure.
   */
  thumbsOrigin?: string;
  /** The previews of the viewer wait for `releasePreviews()` (to see the thumbnail first). */
  holdPreviews?: boolean;
}

/** A tus upload received by the mock: its metadata and where it stands. */
export interface MockUpload {
  id: string;
  metadata: Record<string, string>;
  /** Where the media goes: the target folder, or the sub-folder of its `relativePath`. */
  folderId: string;
  size: number;
  offset: number;
  terminated: boolean;
  /** Each PATCH: where it started (`Upload-Offset`), and the bytes kept from it. */
  patches: { offset: number; kept: number }[];
}

function decodeTusMetadata(header: string | null): Record<string, string> {
  const metadata: Record<string, string> = {};
  for (const pair of (header ?? "").split(",")) {
    const [key, value = ""] = pair.trim().split(" ");
    if (key) metadata[key] = Buffer.from(value, "base64").toString("utf8");
  }
  return metadata;
}

/** Unique media id: the folder's last 3 hex digits, then the index. */
function mediaId(folderId: string, index: number): string {
  return `10000000-0000-4000-8${folderId.slice(-3)}-${String(index).padStart(12, "0")}`;
}

/**
 * A media of the mocked API: uploads are `pending` (the mock never processes
 * them), the demo media of the tree are `ready`, until `setMediaStatus`.
 */
function mockMedia(
  folderId: string,
  index: number,
  filename: string,
  size = 2_400_000,
  ready = false,
) {
  const video = /\.(mov|mp4|mkv)$/i.test(filename);
  const id = mediaId(folderId, index);
  return {
    id,
    folderId,
    type: video ? "video" : "photo",
    filename,
    sizeBytes: size,
    mime: video ? "video/quicktime" : "image/jpeg",
    // Demo media are processed: landscape photos, Full HD videos.
    width: ready ? (video ? 1920 : 4032) : null,
    height: ready ? (video ? 1080 : 3024) : null,
    durationS: video && ready ? 42 + (index % 300) : null,
    takenAt: at,
    blurhash: ready ? READY_BLURHASH : null,
    thumbUrl: ready ? thumbUrlOf(id) : null,
    status: (ready ? "ready" : "pending") as MockMediaStatus,
    error: null as string | null,
    createdAt: at,
  };
}

/** The mock refuses this file name server-side (415), to show the server's answer. */
export const SERVER_REFUSED_NAME = "refuse-serveur.jpg";

interface CreatedFolder {
  id: string;
  parentId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  childCount: number;
  mediaCount: number;
}

const byName = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

/** Id of the demo media `index` (0-based, newest first) of a folder of the tree. */
export function demoMediaId(folderId: string, index: number): string {
  return mediaId(folderId, 500_000 + index);
}

type MockMediaStatus = "pending" | "processing" | "ready" | "error";
/** A server event as `GET /events` sends it (see `serverEventSchema`). */
export type MockServerEvent =
  | {
      type: "media.status";
      mediaId: string;
      folderId: string;
      status: MockMediaStatus;
      error: string | null;
    }
  | {
      type: "media.progress";
      mediaId: string;
      folderId: string;
      percent: number;
      current: string | null;
      playable: boolean;
    };

/** Signed URL of a media's thumbnail in the mocked S3 (its color varies with the id). */
function thumbUrlOf(id: string): string {
  return derivedUrlOf(id, "thumb");
}

/** Signed URL of a derivative in the mocked S3. */
function derivedUrlOf(id: string, kind: string): string {
  return `${thumbsOrigin ?? MOCK_S3}/derived/${id}/${kind}?X-Amz-Expires=900`;
}

/** The pictures `GET /media/:id` gives a ready media, with their size. */
function pictureVariants(item: ReturnType<typeof mockMedia>) {
  if (item.status !== "ready") return [];
  const landscape = (long: number, kind: string, mime: string) => {
    const ratio = (item.height ?? 3) / (item.width ?? 4);
    return {
      kind,
      url: derivedUrlOf(item.id, kind),
      mime,
      width: long,
      height: Math.round(long * ratio),
      sizeBytes: 100_000,
    };
  };
  return [
    landscape(533, "thumb", "image/webp"),
    ...(item.type === "video"
      ? [landscape(2048, "poster", "image/webp")]
      : [
          landscape(2048, "preview_avif", "image/avif"),
          landscape(2048, "preview_webp", "image/webp"),
        ]),
  ];
}

/** Blurhash of the media the mock marks ready. */
const READY_BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";

/**
 * Stand-in for the browser's EventSource, installed before the app loads:
 * Playwright cannot hold a streamed response open, so the tests push the
 * server events with `emitServerEvent` and cut the stream with
 * `cutServerEvents`. The real stream is tested on the API side.
 */
function installFakeEventSource() {
  interface FakeSource {
    url: string;
    readyState: number;
    onopen: (() => void) | null;
    onerror: (() => void) | null;
    listeners: Map<string, ((message: { data: string }) => void)[]>;
  }
  const sources: FakeSource[] = [];
  class FakeEventSource {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSED = 2;
    readonly source: FakeSource;
    constructor(url: string) {
      this.source = { url, readyState: 0, onopen: null, onerror: null, listeners: new Map() };
      sources.push(this.source);
      setTimeout(() => {
        if (this.source.readyState !== 0) return;
        this.source.readyState = 1;
        this.source.onopen?.();
      }, 10);
    }
    get readyState() {
      return this.source.readyState;
    }
    set onopen(listener: (() => void) | null) {
      this.source.onopen = listener;
    }
    set onerror(listener: (() => void) | null) {
      this.source.onerror = listener;
    }
    addEventListener(type: string, listener: (message: { data: string }) => void) {
      this.source.listeners.set(type, [...(this.source.listeners.get(type) ?? []), listener]);
    }
    close() {
      this.source.readyState = 2;
    }
  }
  Object.assign(window, {
    EventSource: FakeEventSource,
    __serverEvents: {
      opened: () => sources.length,
      open: () => sources.filter((source) => source.readyState === 1).length,
      emit: (type: string, data: string) => {
        for (const source of sources) {
          if (source.readyState !== 1) continue;
          for (const listener of source.listeners.get(type) ?? []) listener({ data });
        }
      },
      /** The server went away with an error status: the browser closes the stream. */
      cut: () => {
        for (const source of sources) {
          if (source.readyState === 2) continue;
          source.readyState = 2;
          source.onerror?.();
        }
      },
    },
  });
}

interface ServerEventsHandle {
  opened: () => number;
  open: () => number;
  emit: (type: string, data: string) => void;
  cut: () => void;
}

/** Pushes a server event to the page's open streams. */
export async function emitServerEvent(page: Page, event: MockServerEvent) {
  await page.evaluate(
    ([type, data]) => {
      (window as unknown as { __serverEvents: ServerEventsHandle }).__serverEvents.emit(type, data);
    },
    [event.type, JSON.stringify(event)] as const,
  );
}

/** Streams opened so far, and those open now. */
export async function serverEventStreams(page: Page) {
  return page.evaluate(() => {
    const handle = (window as unknown as { __serverEvents: ServerEventsHandle }).__serverEvents;
    return { opened: handle.opened(), open: handle.open() };
  });
}

/** Cuts the page's streams as an API restart would (error status: the browser gives up). */
export async function cutServerEvents(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __serverEvents: ServerEventsHandle }).__serverEvents.cut();
  });
}

/** Mocked API: one account, the remaining-attempts header, and the session. */
export async function mockApi(page: Page, options: MockApiOptions = {}) {
  let signedIn = options.signedIn ?? false;
  mediaCountOverrides = options.mediaCounts ?? {};
  thumbsOrigin = options.thumbsOrigin;
  let remaining = 5;
  let apiDown = options.apiDown ?? false;
  /** Folders created through POST /folders, and names another device took meanwhile. */
  const created: CreatedFolder[] = [];
  const takenElsewhere = new Set<string>();
  let createDown = false;
  const requests: { parentId: string; name: string }[] = [];
  /** Names given by PATCH /folders/:id, by folder id. */
  const renamed = new Map<string, string>();
  const renameRequests: { id: string; name: string }[] = [];
  const nameOf = (item: { id: string; name: string }) => renamed.get(item.id) ?? item.name;
  /** tus uploads, and the media they created, newest last. */
  const uploads: MockUpload[] = [];
  const uploadedMedia: ReturnType<typeof mockMedia>[] = [];
  let cutUploads = options.cutUploads ?? false;
  let uploadsDown = false;
  let releaseHeld: () => void = () => undefined;
  let held = new Promise<void>((resolve) => {
    releaseHeld = resolve;
  });
  const uploadedCount = (folderId: string) =>
    uploadedMedia.filter((item) => item.folderId === folderId).length;
  /** Processing state set by the test, by media id (the others stay pending). */
  const statuses = new Map<string, { status: MockMediaStatus; error: string | null }>();
  const retried: string[] = [];
  const requestCounts = { media: 0, processing: 0 };
  /** Query strings of GET /folders/:id/media, in order. */
  const mediaQueries: Record<string, string>[] = [];
  /** A media with the status the test gave it. */
  const withStatus = (item: ReturnType<typeof mockMedia>) => {
    const state = statuses.get(item.id);
    if (!state) return item;
    const ready = state.status === "ready";
    return {
      ...item,
      ...state,
      blurhash: ready ? READY_BLURHASH : null,
      thumbUrl: ready ? thumbUrlOf(item.id) : null,
    };
  };
  /** Every media of a folder of the tree, uploaded ones first. */
  const folderMedia = (id: string) => {
    const key = folderKeys.find((other) => tree[other].id === id);
    return [
      ...uploadedMedia.filter((item) => item.folderId === id).reverse(),
      ...(key
        ? Array.from({ length: mediaCountOf(key) }, (_, i) =>
            mockMedia(
              id,
              500_000 + i,
              // Every 12th, from the 6th, is a video: it sorts last by name.
              i % 12 === 5
                ? `VID_${String(i + 1).padStart(4, "0")}.mp4`
                : `IMG_${String(i + 1).padStart(4, "0")}.jpg`,
              2_400_000,
              true,
            ),
          )
        : []),
    ].map(withStatus);
  };

  /** A folder's media in the grid's order. */
  const orderedMedia = (folderId: string, sort: string) =>
    sort === "name"
      ? folderMedia(folderId).sort((a, b) => byName.compare(a.filename, b.filename))
      : folderMedia(folderId);

  await page.addInitScript(installFakeEventSource);

  /** A created folder with its counts. */
  const withCounts = (folder: CreatedFolder): CreatedFolder => ({
    ...folder,
    childCount: created.filter((other) => other.parentId === folder.id).length,
    mediaCount: uploadedCount(folder.id),
  });

  /** Body of GET /folders/:id for a folder created in the test. */
  const createdDetail = (folder: CreatedFolder) => {
    const chain: { id: string; name: string }[] = [];
    let parentId: string | null = folder.id;
    let base: FolderKey | undefined;
    while (parentId) {
      const id: string = parentId;
      const made = created.find((other) => other.id === id);
      if (!made) {
        base = folderKeys.find((other) => tree[other].id === id);
        break;
      }
      chain.unshift({ id: made.id, name: made.name });
      parentId = made.parentId;
    }
    return {
      folder: withCounts(folder),
      breadcrumb: [...(base ? folderDetail(base).breadcrumb : []), ...chain],
      children: created
        .filter((other) => other.parentId === folder.id)
        .map(withCounts)
        .sort((a, b) => byName.compare(a.name, b.name)),
    };
  };

  /**
   * Like the API (US-11): finds or creates the folders of a file's
   * `relativePath` below `folderId`, and returns the deepest.
   */
  const ensureFolderPath = (folderId: string, relativePath: string | undefined): string => {
    let current = folderId;
    for (const name of (relativePath ?? "").split("/").filter(Boolean).slice(0, -1)) {
      const parentKey = folderKeys.find((other) => tree[other].id === current);
      const existing =
        folderKeys.find(
          (other) => parentKey && tree[other].parent === parentKey && tree[other].name === name,
        ) ?? undefined;
      if (existing) {
        current = tree[existing].id;
        continue;
      }
      const made = created.find((folder) => folder.parentId === current && folder.name === name);
      if (made) {
        current = made.id;
        continue;
      }
      const folder: CreatedFolder = {
        id: `00000000-0000-4000-8000-${String(900000000000 + created.length)}`,
        parentId: current,
        name,
        createdAt: at,
        updatedAt: at,
        childCount: 0,
        mediaCount: 0,
      };
      created.push(folder);
      current = folder.id;
    }
    return current;
  };

  await page.route("/api/me", (route) => {
    if (apiDown) return route.fulfill({ status: 503, body: "Service Unavailable" });
    return signedIn
      ? route.fulfill({ json: { user } })
      : route.fulfill({
          status: 401,
          json: { error: "unauthorized", message: "Connecte-toi pour continuer." },
        });
  });

  await page.route("/api/auth/sign-in/email", async (route) => {
    if (options.rateLimited || remaining === 0) {
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "42", "X-RateLimit-Remaining": "0" },
        json: { code: "TOO_MANY_ATTEMPTS" },
      });
    }
    remaining -= 1;
    const body = route.request().postDataJSON() as { email: string; password: string };
    const headers = { "X-RateLimit-Remaining": String(remaining) };
    if (body.email === user.email && body.password === password) {
      signedIn = true;
      return route.fulfill({ headers, json: { user } });
    }
    return route.fulfill({
      status: 401,
      headers,
      json: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
    });
  });

  await page.route(/\/api\/folders\/[^/]+$/, async (route) => {
    if (!signedIn) {
      return route.fulfill({
        status: 401,
        json: { error: "unauthorized", message: "Connecte-toi pour continuer." },
      });
    }
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop() ?? "");
    const key = id === "root" ? "root" : folderKeys.find((other) => tree[other].id === id);
    const madeHere = created.find((folder) => folder.id === id);
    if (!key && madeHere) return route.fulfill({ json: createdDetail(madeHere) });
    if (!key) {
      return route.fulfill({
        status: 404,
        json: { error: "not_found", message: "Ce dossier est introuvable." },
      });
    }
    const detail = folderDetail(key);
    const extra = created.filter((folder) => folder.parentId === detail.folder.id);
    const children = [
      ...detail.children.map((child) => ({
        ...child,
        mediaCount: child.mediaCount + uploadedCount(child.id),
      })),
      ...extra.map(withCounts),
    ].map((child) => ({ ...child, name: nameOf(child) }));

    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { name: string };
      renameRequests.push({ id: detail.folder.id, name: body.name });
      if (options.renameDelayMs) await new Promise((r) => setTimeout(r, options.renameDelayMs));
      if (createDown) return route.abort("internetdisconnected");
      if (key === "root") {
        return route.fulfill({
          status: 400,
          json: { error: "bad_request", message: "« Mes photos » ne peut pas être renommé." },
        });
      }
      const name = body.name.trim();
      const parentId = detail.folder.parentId;
      const siblings: { id: string; name: string }[] = folderKeys
        .filter((other) => tree[other].parent === tree[key].parent)
        .map((other) => ({ id: tree[other].id, name: tree[other].name }));
      siblings.push(...created.filter((f) => f.parentId === parentId));
      const taken = siblings.some(
        (other) => other.id !== detail.folder.id && nameOf(other) === name,
      );
      if (taken || takenElsewhere.has(name)) {
        return route.fulfill({
          status: 409,
          json: { error: "conflict", message: `Un dossier « ${name} » existe déjà ici.` },
        });
      }
      renamed.set(detail.folder.id, name);
      return route.fulfill({
        json: { ...detail.folder, name, childCount: detail.folder.childCount + extra.length },
      });
    }

    return route.fulfill({
      json: {
        folder: {
          ...detail.folder,
          name: nameOf(detail.folder),
          childCount: detail.folder.childCount + extra.length,
          mediaCount: detail.folder.mediaCount + uploadedCount(detail.folder.id),
        },
        breadcrumb: detail.breadcrumb.map((item) => ({ ...item, name: nameOf(item) })),
        children: children.sort((a, b) => byName.compare(a.name, b.name)),
      },
    });
  });

  await page.route("/api/folders", async (route) => {
    const body = route.request().postDataJSON() as { parentId: string; name: string };
    requests.push(body);
    if (options.createDelayMs) await new Promise((r) => setTimeout(r, options.createDelayMs));
    if (createDown) return route.abort("internetdisconnected");
    const name = body.name.trim();
    const parentKey = folderKeys.find((other) => tree[other].id === body.parentId);
    const siblings = [
      ...folderKeys.filter((other) => parentKey && tree[other].parent === parentKey),
    ].map((other) => tree[other].name as string);
    siblings.push(...created.filter((f) => f.parentId === body.parentId).map((f) => f.name));
    if (siblings.includes(name) || takenElsewhere.has(name)) {
      return route.fulfill({
        status: 409,
        json: { error: "conflict", message: `Un dossier « ${name} » existe déjà ici.` },
      });
    }
    const folder: CreatedFolder = {
      id: `00000000-0000-4000-8000-${String(900000000000 + created.length)}`,
      parentId: body.parentId,
      name,
      createdAt: at,
      updatedAt: at,
      childCount: 0,
      mediaCount: 0,
    };
    created.push(folder);
    return route.fulfill({ status: 201, json: folder });
  });

  // Thumbnails of the mocked S3: a PNG whose color follows the media's id.
  const thumbRequests: string[] = [];
  let thumbsExpired = false;
  let releasePreviewsHeld: () => void = () => undefined;
  let previewsHeld = options.holdPreviews
    ? new Promise<void>((resolve) => {
        releasePreviewsHeld = resolve;
      })
    : Promise.resolve();
  await page.route(`${MOCK_S3}/**`, async (route) => {
    const url = new URL(route.request().url());
    thumbRequests.push(url.pathname);
    if (/\/(preview_avif|preview_webp|poster)$/.test(url.pathname)) await previewsHeld;
    if (thumbsExpired) {
      return route.fulfill({ status: 403, contentType: "application/xml", body: "<Error/>" });
    }
    const seed = crc32(url.pathname);
    return route.fulfill({
      contentType: "image/png",
      headers: { "Cache-Control": "private, max-age=600" },
      body: pngOf(seed & 0xff, (seed >> 8) & 0xff, (seed >> 16) & 0xff),
    });
  });

  // A folder's media: those uploaded in the test (newest first), then the demo ones.
  await page.route(/\/api\/folders\/[^/]+\/media(\?.*)?$/, (route) => {
    requestCounts.media += 1;
    const url = new URL(route.request().url());
    mediaQueries.push(Object.fromEntries(url.searchParams));
    const id = url.pathname.split("/").at(-2) ?? "";
    const key = folderKeys.find((other) => tree[other].id === id);
    if (!key && created.some((folder) => folder.id === id)) {
      return route.fulfill({ json: { items: folderMedia(id), nextCursor: null } });
    }
    if (!key) {
      return route.fulfill({
        status: 404,
        json: { error: "not_found", message: "Ce dossier est introuvable." },
      });
    }
    const sort = url.searchParams.get("sort") ?? "date";
    const all = orderedMedia(id, sort);
    const limit = Number(url.searchParams.get("limit") ?? "60");
    // The cursor holds its order, as the API's does: a cursor of the other order is refused.
    const [cursorSort, offset = "0"] = (url.searchParams.get("cursor") ?? `${sort}:0`).split(":");
    if (cursorSort !== sort) {
      return route.fulfill({
        status: 400,
        json: { error: "bad_request", message: "La requête est invalide." },
      });
    }
    const start = Number(offset);
    const items = all.slice(start, start + limit);
    const next = start + limit < all.length ? `${sort}:${start + limit}` : null;
    return route.fulfill({ json: { items, nextCursor: next } });
  });

  // tus: creation (POST /uploads), then PATCH, HEAD and DELETE on /uploads/:id.
  await page.route("/api/uploads", (route) => {
    const request = route.request();
    const metadata = decodeTusMetadata(request.headers()["upload-metadata"] ?? null);
    if (metadata.filename === SERVER_REFUSED_NAME) {
      return route.fulfill({
        status: 415,
        json: {
          error: "unsupported_media_type",
          message: "Ce format n'est pas pris en charge.",
        },
      });
    }
    const upload: MockUpload = {
      id: String(uploads.length + 1),
      metadata,
      folderId: ensureFolderPath(metadata.folderId ?? "", metadata.relativePath),
      size: Number(request.headers()["upload-length"]),
      offset: 0,
      terminated: false,
      patches: [],
    };
    uploads.push(upload);
    return route.fulfill({
      status: 201,
      headers: { "Tus-Resumable": "1.0.0", Location: `uploads/${upload.id}` },
      body: "",
    });
  });

  await page.route(/\/api\/uploads\/[^/]+$/, async (route) => {
    const request = route.request();
    const upload = uploads.find((item) => request.url().endsWith(`/uploads/${item.id}`));
    const headers = { "Tus-Resumable": "1.0.0" };
    if (!upload) return route.fulfill({ status: 404, body: "" });
    if (uploadsDown) return route.fulfill({ status: 503, body: "Service Unavailable" });
    if (request.method() === "DELETE") {
      upload.terminated = true;
      return route.fulfill({ status: 204, headers });
    }
    if (request.method() === "HEAD") {
      return route.fulfill({
        status: 200,
        headers: {
          ...headers,
          "Upload-Offset": String(upload.offset),
          "Upload-Length": String(upload.size),
        },
      });
    }
    const length = request.postDataBuffer()?.byteLength ?? 0;
    const from = Number(request.headers()["upload-offset"]);
    if (from !== upload.offset) {
      return route.fulfill({ status: 409, headers, body: "" }).catch(() => undefined);
    }
    if (cutUploads) {
      // The server stores what arrived before the cut: half of the file at most.
      const kept = Math.max(0, Math.min(length, Math.floor(upload.size / 2) - upload.offset));
      upload.offset += kept;
      upload.patches.push({ offset: from, kept });
      return route.abort("connectionreset");
    }
    if (options.holdUploads) await held;
    if (upload.terminated) return route.fulfill({ status: 404, body: "" }).catch(() => undefined);
    upload.offset += length;
    upload.patches.push({ offset: from, kept: length });
    if (upload.offset >= upload.size) {
      uploadedMedia.push(
        mockMedia(
          upload.folderId,
          uploadedMedia.length + 1,
          upload.metadata.filename ?? "",
          upload.size,
        ),
      );
    }
    // The request may have been cancelled meanwhile.
    await route
      .fulfill({ status: 204, headers: { ...headers, "Upload-Offset": String(upload.offset) } })
      .catch(() => undefined);
  });

  // « Traitements » panel: the media of the tree and the uploads, by status.
  await page.route("/api/media/processing", (route) => {
    requestCounts.processing += 1;
    const folderNames = new Map<string, string | null>([
      ...folderKeys.map((key) => [tree[key].id, key === "root" ? null : tree[key].name] as const),
      ...created.map((folder) => [folder.id, folder.name] as const),
    ]);
    const all = [...folderNames.keys()].flatMap(folderMedia).map((item) => ({
      id: item.id,
      folderId: item.folderId,
      folderName: folderNames.get(item.folderId) ?? null,
      type: item.type,
      filename: item.filename,
      status: item.status,
      error: item.error,
      progress: null,
      createdAt: item.createdAt,
    }));
    const count = (status: MockMediaStatus) => all.filter((item) => item.status === status).length;
    return route.fulfill({
      json: {
        pendingCount: count("pending"),
        processingCount: count("processing"),
        errorCount: count("error"),
        active: [
          ...all.filter((item) => item.status === "processing"),
          ...all.filter((item) => item.status === "pending"),
        ].slice(0, 20),
        errors: all.filter((item) => item.status === "error").slice(0, 50),
      },
    });
  });

  // A media for the viewer: its pictures and its neighbors in the grid's order (4 on each side).
  const detailRequests: { id: string; sort: string }[] = [];
  await page.route(/\/api\/media\/[0-9a-f-]{36}(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    const id = url.pathname.split("/").at(-1) ?? "";
    const sort = url.searchParams.get("sort") ?? "date";
    detailRequests.push({ id, sort });
    const folderId = [
      ...folderKeys.map((key) => tree[key].id),
      ...created.map((folder) => folder.id),
    ].find((candidate) => folderMedia(candidate).some((item) => item.id === id));
    const list = folderId ? orderedMedia(folderId, sort) : [];
    const index = list.findIndex((item) => item.id === id);
    const item = list[index];
    if (!item) {
      return route.fulfill({
        status: 404,
        json: { error: "not_found", message: "Ce média est introuvable." },
      });
    }
    return route.fulfill({
      json: {
        ...item,
        exif: null,
        lat: null,
        lng: null,
        variants: pictureVariants(item),
        siblings: {
          sort,
          index,
          total: list.length,
          previous: list.slice(Math.max(0, index - 4), index).reverse(),
          next: list.slice(index + 1, index + 5),
        },
      },
    });
  });

  await page.route(/\/api\/media\/[^/]+\/retry$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2) ?? "";
    const item = [...folderKeys.map((key) => tree[key].id), ...created.map((folder) => folder.id)]
      .flatMap(folderMedia)
      .find((candidate) => candidate.id === id);
    if (item?.status !== "error") {
      return route.fulfill({
        status: 409,
        json: { error: "conflict", message: "Ce média n'est pas en échec : rien à relancer." },
      });
    }
    retried.push(id);
    statuses.set(id, { status: "pending", error: null });
    return route.fulfill({ json: { ...item, status: "pending", error: null } });
  });

  await page.route("/api/auth/sign-out", (route) => {
    signedIn = false;
    return route.fulfill({ json: { success: true } });
  });

  return {
    /** Sets a media's processing status as the API would read it (tile, panel). */
    setMediaStatus: (id: string, status: MockMediaStatus, error: string | null = null) => {
      statuses.set(id, { status, error });
    },
    /** Ids of the media relaunched with POST /media/:id/retry. */
    retried: () => retried,
    /** GET /folders/:id/media and GET /media/processing received so far. */
    requestCounts: () => ({ ...requestCounts }),
    /** Query strings of the GET /folders/:id/media received, in order. */
    mediaQueries: () => mediaQueries,
    /** Paths of the files (thumbnails, previews) the page loaded from the mocked S3. */
    thumbRequests: () => thumbRequests,
    /** GET /media/:id received so far. */
    detailRequests: () => detailRequests,
    /** Lets the held previews load (with `holdPreviews`). */
    releasePreviews: () => {
      releasePreviewsHeld();
      previewsHeld = Promise.resolve();
    },
    /** The mocked S3 answers 403 to every thumbnail, as for expired signed URLs. */
    setThumbsExpired: (expired: boolean) => {
      thumbsExpired = expired;
    },
    setApiDown: (down: boolean) => {
      apiDown = down;
    },
    /** The next creations or renames to this name answer 409, as if another device took it. */
    takeNameElsewhere: (name: string) => {
      takenElsewhere.add(name);
    },
    /** POST /folders and PATCH /folders/:id fail without an answer. */
    setCreateDown: (down: boolean) => {
      createDown = down;
    },
    /** Bodies of the POST /folders received so far. */
    createRequests: () => requests,
    /** Folder ids and bodies of the PATCH /folders/:id received so far. */
    renameRequests: () => renameRequests,
    /** tus uploads created so far. */
    uploads: () => uploads,
    /**
     * The tree below a folder as sorted lines (`Voyage/`, `Voyage/a.jpg`):
     * folders created and files uploaded in the test.
     */
    treeBelow: (folderId: string): string[] => {
      const lines: string[] = [];
      const walk = (id: string, prefix: string) => {
        for (const item of uploadedMedia.filter((media) => media.folderId === id)) {
          lines.push(`${prefix}${item.filename}`);
        }
        for (const folder of created.filter((other) => other.parentId === id)) {
          lines.push(`${prefix}${folder.name}/`);
          walk(folder.id, `${prefix}${folder.name}/`);
        }
      };
      walk(folderId, "");
      return lines.sort();
    },
    /** tus HEAD, PATCH and DELETE answer 503, as when the tunnel or the API is down. */
    setUploadsDown: (down: boolean) => {
      uploadsDown = down;
    },
    /** Stops (or starts again) cutting the connection of tus PATCH requests. */
    setCutUploads: (cut: boolean) => {
      cutUploads = cut;
    },
    /** Lets the held tus PATCH requests answer (with `holdUploads`). */
    releaseUploads: () => {
      releaseHeld();
      held = Promise.resolve();
    },
  };
}

export async function signIn(page: Page) {
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

/** Opens the account menu: the avatar menu on desktop, the "Plus" sheet on mobile. */
export async function openAccount(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page
      .getByRole("navigation", { name: "Navigation principale" })
      .getByRole("button", { name: "Plus" })
      .click();
    return page.getByRole("dialog", { name: "Plus" });
  }
  await page.getByRole("button", { name: "Compte de Mathys Nourry" }).click();
  return page.getByRole("menu", { name: "Compte" });
}
