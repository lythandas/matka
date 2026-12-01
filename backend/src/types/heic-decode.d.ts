// heic-decode ships no TypeScript declarations — it is a tiny wasm wrapper
// (libheif-js) that exports the decode function itself (CJS callable module
// with an `all` property), hence the `export =` shape below.
declare module 'heic-decode' {
  interface DecodedImage {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  }
  interface DecodableImage {
    width: number;
    height: number;
    decode(): Promise<DecodedImage>;
  }
  function decode(input: { buffer: Buffer }): Promise<DecodedImage>;
  namespace decode {
    export function all(input: { buffer: Buffer }): Promise<DecodableImage[] & { dispose(): void }>;
  }
  export = decode;
}
