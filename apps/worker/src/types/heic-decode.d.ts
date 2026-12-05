// heic-decode ships no types; only the single-image call is used.
declare module "heic-decode" {
  interface DecodedHeic {
    width: number;
    height: number;
    /** RGBA, 4 bytes per pixel, rows top to bottom. */
    data: Uint8ClampedArray;
  }

  function decode(input: { buffer: Uint8Array }): Promise<DecodedHeic>;

  // eslint-disable-next-line no-restricted-exports -- mirrors the package's CommonJS export
  export default decode;
}
