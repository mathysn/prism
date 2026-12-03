import type { FolderDetail } from "@prism/shared";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showToast } from "../../components/ui/toaster";
import { folderKeys } from "./folder-api";
import { JAPON_ID, ROOT_ID, japonDetail, summary } from "./folder-test-data";
import { renameFolderMutationOptions } from "./rename-folder";

vi.mock("../../components/ui/toaster", () => ({ showToast: vi.fn() }));

const KYOTO_ID = "c0000000-0000-4000-8000-00000000000a";
const VACANCES_ID = "a0a0a0a0-0000-4000-8000-000000000000";
let queryClient: QueryClient;
let resolveFetch: (response: Response) => void;

/** Kyoto's own page, below Japon. */
const kyotoDetail: FolderDetail = {
  folder: summary(KYOTO_ID, "Kyoto"),
  breadcrumb: [...japonDetail.breadcrumb, { id: KYOTO_ID, name: "Kyoto" }],
  children: [],
};

function cached(id: string): FolderDetail | undefined {
  return queryClient.getQueryData<FolderDetail>(folderKeys.detail(id));
}

function rename(id: string, name: string, previousName: string) {
  const observer = new MutationObserver(queryClient, renameFolderMutationOptions(queryClient));
  return observer.mutate({ id, name, previousName });
}

async function untilRequested() {
  await vi.waitFor(() => {
    expect(fetch).toHaveBeenCalled();
  });
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(folderKeys.detail(JAPON_ID), japonDetail);
  queryClient.setQueryData(folderKeys.detail(KYOTO_ID), kyotoDetail);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(showToast).mockClear();
  queryClient.clear();
});

describe("renaming a folder", () => {
  it("patches the folder with the new name", async () => {
    void rename(KYOTO_ID, "Arashiyama", "Kyoto").catch(() => undefined);
    await untilRequested();
    const [url, init] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe(`/api/folders/${KYOTO_ID}`);
    expect(init?.method).toBe("PATCH");
    expect(typeof init?.body === "string" && JSON.parse(init.body)).toEqual({
      name: "Arashiyama",
    });
  });

  it("renames at once on the card (re-sorted), the page and the breadcrumbs below", async () => {
    const done = rename(KYOTO_ID, "Uji", "Kyoto");
    await untilRequested();
    expect(cached(JAPON_ID)?.children.map((child) => child.name)).toEqual(["Tokyo", "Uji"]);
    expect(cached(KYOTO_ID)?.folder.name).toBe("Uji");
    expect(cached(KYOTO_ID)?.breadcrumb.at(-1)).toEqual({ id: KYOTO_ID, name: "Uji" });

    resolveFetch(Response.json(summary(KYOTO_ID, "Uji")));
    await done;
    expect(cached(KYOTO_ID)?.folder.name).toBe("Uji");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("renames an ancestor in the breadcrumbs of the cached pages below it", async () => {
    void rename(VACANCES_ID, "Voyages", "Vacances").catch(() => undefined);
    await untilRequested();
    for (const id of [JAPON_ID, KYOTO_ID]) {
      expect(
        cached(id)
          ?.breadcrumb.map((item) => item.name)
          .slice(0, 2),
      ).toEqual(["Dossiers", "Voyages"]);
      expect(cached(id)?.breadcrumb[0]?.id).toBe(ROOT_ID);
    }
  });

  it("puts the old name back and shows a toast when the API refuses", async () => {
    const done = rename(KYOTO_ID, "Tokyo", "Kyoto");
    await untilRequested();
    resolveFetch(
      Response.json(
        { error: "conflict", message: "Un dossier « Tokyo » existe déjà ici." },
        { status: 409 },
      ),
    );
    await expect(done).rejects.toThrow();
    expect(cached(JAPON_ID)).toEqual(japonDetail);
    expect(cached(KYOTO_ID)).toEqual(kyotoDetail);
    expect(showToast).toHaveBeenCalledWith(
      "error",
      "Impossible de renommer « Kyoto »",
      "Un dossier « Tokyo » existe déjà ici.",
    );
  });

  it("puts the old name back when the network fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(rename(KYOTO_ID, "Uji", "Kyoto")).rejects.toThrow();
    expect(cached(JAPON_ID)).toEqual(japonDetail);
    expect(showToast).toHaveBeenCalledWith(
      "error",
      "Impossible de renommer « Kyoto »",
      "Le serveur ne répond pas. Vérifie ta connexion et réessaie.",
    );
  });
});
