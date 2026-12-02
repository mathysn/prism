import type { FolderDetail } from "@prism/shared";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showToast } from "../../components/ui/toaster";
import { createFolderMutationOptions } from "./create-folder";
import { folderKeys } from "./folder-api";
import { isPendingFolderId } from "./folder-cache";
import { JAPON_ID, japonDetail, summary } from "./folder-test-data";

vi.mock("../../components/ui/toaster", () => ({ showToast: vi.fn() }));

const NARA_ID = "d0000000-0000-4000-8000-00000000000c";
let queryClient: QueryClient;
let resolveFetch: (response: Response) => void;

function detail(): FolderDetail | undefined {
  return queryClient.getQueryData<FolderDetail>(folderKeys.detail(JAPON_ID));
}

function create(name: string) {
  const observer = new MutationObserver(queryClient, createFolderMutationOptions(queryClient));
  return observer.mutate({ parentId: JAPON_ID, queryId: JAPON_ID, name });
}

/** Lets the mutation reach the request (onMutate is async). */
async function untilRequested() {
  await vi.waitFor(() => {
    expect(fetch).toHaveBeenCalled();
  });
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(folderKeys.detail(JAPON_ID), japonDetail);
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

describe("creating a folder", () => {
  it("posts the parent and the name", async () => {
    void create("Nara").catch(() => undefined);
    await untilRequested();
    const [url, init] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe("/api/folders");
    expect(init?.method).toBe("POST");
    expect(typeof init?.body === "string" && JSON.parse(init.body)).toEqual({
      parentId: JAPON_ID,
      name: "Nara",
    });
  });

  it("shows the folder at once, then swaps in the created one", async () => {
    const done = create("Nara");
    await untilRequested();
    const pending = detail()?.children[1];
    expect(pending?.name).toBe("Nara");
    expect(isPendingFolderId(pending?.id ?? "")).toBe(true);
    expect(detail()?.folder.childCount).toBe(3);

    resolveFetch(Response.json(summary(NARA_ID, "Nara"), { status: 201 }));
    await done;
    expect(detail()?.children.map((child) => child.id)).toContain(NARA_ID);
    expect(detail()?.children.some((child) => isPendingFolderId(child.id))).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });

  it("takes the folder back and shows a toast when the API refuses", async () => {
    const done = create("Tokyo");
    await untilRequested();
    expect(detail()?.children).toHaveLength(3);

    resolveFetch(
      Response.json(
        { error: "conflict", message: "Un dossier « Tokyo » existe déjà ici." },
        { status: 409 },
      ),
    );
    await expect(done).rejects.toThrow();
    expect(detail()?.children.map((child) => child.name)).toEqual(["Kyoto", "Tokyo"]);
    expect(detail()?.folder.childCount).toBe(2);
    expect(showToast).toHaveBeenCalledWith(
      "error",
      "Impossible de créer « Tokyo »",
      "Un dossier « Tokyo » existe déjà ici.",
    );
  });

  it("takes the folder back when the network fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(create("Nara")).rejects.toThrow();
    expect(detail()).toEqual(japonDetail);
    expect(showToast).toHaveBeenCalledWith(
      "error",
      "Impossible de créer « Nara »",
      "Le serveur ne répond pas. Vérifie ta connexion et réessaie.",
    );
  });
});
