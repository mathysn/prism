import type { UploadItem } from "./upload-manager";

export const VIDEO_NAME = /\.(mp4|m4v|mov|mkv)$/i;

/**
 * The file's name, after its folders for a file of a whole folder
 * (Kyoto/IMG_4821.HEIC): when space runs out the folders shorten first.
 */
export function FileLabel({ item }: { item: Pick<UploadItem, "name" | "relativePath"> }) {
  const slash = item.relativePath?.lastIndexOf("/") ?? -1;
  if (!item.relativePath || slash < 0) {
    return <span className="truncate font-semibold">{item.name}</span>;
  }
  return (
    <span className="flex min-w-0 font-semibold">
      <span className="min-w-0 truncate">{item.relativePath.slice(0, slash + 1)}</span>
      <span className="max-w-full flex-none truncate">{item.relativePath.slice(slash + 1)}</span>
    </span>
  );
}
