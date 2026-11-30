import ImagePreview from "./image-preview/main";
// 完整入口：显式注册 PDF 栅格化器到 window.__LZT_PDF_RENDER__（core 入口无此调用）。
import { registerPdfRender } from "./src/utils/pdf-render.js";

registerPdfRender();

// 样式不随 JS 打包；请按 README 引入 theme-chalk 中的 image 相关样式。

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
