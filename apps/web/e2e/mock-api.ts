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

function summary(key: FolderKey) {
  const node = tree[key];
  return {
    id: node.id,
    parentId: node.parent ? tree[node.parent].id : null,
    name: node.name,
    createdAt: at,
    updatedAt: at,
    childCount: folderKeys.filter((other) => tree[other].parent === key).length,
    mediaCount: node.media,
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
}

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

/** Mocked API: one account, the remaining-attempts header, and the session. */
export async function mockApi(page: Page, options: MockApiOptions = {}) {
  let signedIn = options.signedIn ?? false;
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
    if (!key) {
      return route.fulfill({
        status: 404,
        json: { error: "not_found", message: "Ce dossier est introuvable." },
      });
    }
    const detail = folderDetail(key);
    const extra = created.filter((folder) => folder.parentId === detail.folder.id);
    const children = [...detail.children, ...extra].map((child) => ({
      ...child,
      name: nameOf(child),
    }));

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

  await page.route("/api/auth/sign-out", (route) => {
    signedIn = false;
    return route.fulfill({ json: { success: true } });
  });

  return {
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
