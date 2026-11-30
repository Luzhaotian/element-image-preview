import ImagePreview from "./image-preview/main";

/**
 * 轻量入口：不含 pdfjs-dist，PDF 预览项会提示渲染器未注册。
 * 需要 PDF 时改用默认入口，或自行注册 window.__LZT_PDF_RENDER__。
 */

const components = [ImagePreview];

const install = function (Vue) {
  components.forEach((com) => {
    Vue.component(com.name, com);
  });
};

if (typeof window !== "undefined" && window.Vue) {
  install(window.Vue);
}

export default {
  install,
};
