declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  type Handle = object;
  interface Status {
    code: unknown;
    message: string;
  }
  interface Channel {
    id: unknown;
    width: number;
    height: number;
    stride: number;
    data: Uint8Array;
  }
  interface Decoded {
    image: Handle;
    channels: Channel[];
  }
  /** The parts of libheif that heicly calls. */
  export interface LibHeif {
    heif_error_Ok: unknown;
    heif_colorspace_RGB: unknown;
    heif_chroma_interleaved_RGBA: unknown;
    heif_channel_interleaved: unknown;
    heif_context_alloc(): Handle | null;
    heif_context_free(context: Handle): void;
    heif_context_read_from_memory(context: Handle, bytes: Uint8Array): Status;
    heif_js_context_get_list_of_top_level_image_IDs(context: Handle): number[] | Status;
    heif_js_context_get_image_handle(context: Handle, id: number): Handle | Status;
    heif_js_context_get_primary_image_handle(context: Handle): Handle | Status;
    heif_image_handle_get_width(image: Handle): number;
    heif_image_handle_get_height(image: Handle): number;
    heif_image_handle_release(image: Handle): void;
    heif_js_decode_image2(image: Handle, colorspace: unknown, chroma: unknown): Promise<Decoded | Status>;
    heif_image_release(image: Handle): void;
  }
  export default function createLibHeif(): LibHeif;
}
