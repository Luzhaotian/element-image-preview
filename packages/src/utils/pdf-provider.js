/**
 * PDF 渲染器跨 bundle 桥接。
 *
 * viewer 不直接 import pdf-render，避免 core 产物背上 pdfjs-dist。
 * 完整包加载 `pdf-render.js` 时会把渲染函数注册到 window.__LZT_PDF_RENDER__；
 * core 用户如需 PDF，可自行引入完整包或注册等价实现（签名与
 * renderPdfPagesToBlobUrls(rawEntry, revokeList, options) 一致）。
 */

export function getPdfRenderer() {
  if (
    typeof window !== "undefined" &&
    typeof window.__LZT_PDF_RENDER__ === "function"
  ) {
    return window.__LZT_PDF_RENDER__;
  }
  return null;
}
