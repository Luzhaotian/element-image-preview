import { describe, it, expect } from "vitest";
import {
  inferPreviewKind,
  imageMimeFromMagic,
  PREVIEW_KIND,
} from "../../packages/src/utils/preview-kind.js";

function bytes([...arr]) {
  return new Uint8Array(arr);
}

describe("inferPreviewKind", () => {
  it("detects pdf / image from url extension", () => {
    expect(inferPreviewKind("https://x.com/a.pdf")).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind("https://x.com/A.PDF?ver=2")).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind("/files/scan.pdf#page=1")).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind("https://x.com/a.jpeg")).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind("https://x.com/photo.png?v=3")).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind("a.webp")).toBe(PREVIEW_KIND.IMAGE);
  });

  it("detects type from data: mime", () => {
    expect(inferPreviewKind("data:application/pdf;base64,AAAA")).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind("data:image/png;base64,AAAA")).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind("data:text/plain,hello")).toBe(PREVIEW_KIND.UNKNOWN);
  });

  it("returns unknown for opaque urls and empty values", () => {
    expect(inferPreviewKind("https://x.com/download/12345")).toBe(PREVIEW_KIND.UNKNOWN);
    expect(inferPreviewKind("blob:https://x.com/uuid")).toBe(PREVIEW_KIND.UNKNOWN);
    expect(inferPreviewKind("")).toBe(PREVIEW_KIND.UNKNOWN);
    expect(inferPreviewKind(null)).toBe(PREVIEW_KIND.UNKNOWN);
    expect(inferPreviewKind(undefined)).toBe(PREVIEW_KIND.UNKNOWN);
  });

  it("detects type from Blob / File mime or filename", () => {
    expect(inferPreviewKind(new Blob([], { type: "application/pdf" }))).toBe(
      PREVIEW_KIND.PDF
    );
    expect(inferPreviewKind(new Blob([], { type: "image/jpeg" }))).toBe(
      PREVIEW_KIND.IMAGE
    );
    expect(inferPreviewKind(new Blob([]))).toBe(PREVIEW_KIND.UNKNOWN);
    if (typeof File !== "undefined") {
      expect(inferPreviewKind(new File([], "doc.pdf"))).toBe(PREVIEW_KIND.PDF);
      expect(inferPreviewKind(new File([], "pic.PNG"))).toBe(PREVIEW_KIND.IMAGE);
    }
  });

  it("detects type from binary magic bytes", () => {
    const pdf = bytes([0x25, 0x50, 0x44, 0x46, 0x2d]);
    const png = bytes([0x89, 0x50, 0x4e, 0x47]);
    const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0]);
    const gif = bytes([0x47, 0x49, 0x46, 0x38]);
    expect(inferPreviewKind(pdf.buffer.slice(0))).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind(png)).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind(jpeg.buffer)).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind(gif.buffer)).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind(bytes([1, 2, 3, 4]).buffer)).toBe(PREVIEW_KIND.UNKNOWN);
  });

  it("reads explicit type from object entries, falling back to payload", () => {
    expect(inferPreviewKind({ type: "pdf" })).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind({ kind: "image" })).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind({ type: "image", src: "a.pdf" })).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind({ src: "a.pdf" })).toBe(PREVIEW_KIND.PDF);
    expect(inferPreviewKind({ url: "b.png" })).toBe(PREVIEW_KIND.IMAGE);
    expect(inferPreviewKind({ blob: new Blob([], { type: "application/pdf" }) })).toBe(
      PREVIEW_KIND.PDF
    );
  });
});

describe("imageMimeFromMagic", () => {
  it("maps magic bytes to mime", () => {
    expect(imageMimeFromMagic(bytes([0x89, 0x50, 0x4e, 0x47]).buffer)).toBe(
      "image/png"
    );
    expect(imageMimeFromMagic(bytes([0xff, 0xd8, 0xff]).buffer)).toBe("image/jpeg");
    expect(imageMimeFromMagic(bytes([0x47, 0x49, 0x46, 0x38]).buffer)).toBe(
      "image/gif"
    );
    expect(imageMimeFromMagic(bytes([0, 1, 2, 3]).buffer)).toBe(
      "application/octet-stream"
    );
    expect(imageMimeFromMagic(null)).toBe("application/octet-stream");
  });
});
