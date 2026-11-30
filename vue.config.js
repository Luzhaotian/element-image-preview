const { defineConfig } = require("@vue/cli-service");

const path = require("path");

const isLibBuild = process.env.VUE_CLI_BUILD_TARGET === "lib";

module.exports = defineConfig({
  transpileDependencies: true,
  lintOnSave: false,
  /** 本地与 npm 库构建默认 `/`；GitHub Pages 在 CI 中设置 `VUE_PUBLIC_PATH=/仓库名/` */
  publicPath: process.env.VUE_PUBLIC_PATH || "/",
  css: {
    extract: false,
    loaderOptions: {
      // 主题 SCSS 里有中文注释，sass 因此输出 @charset，压缩链路再把它换成 U+FEFF BOM
      // 顶在首条 @font-face 之前；Chrome 会丢弃这条 at-rule，导致所有 el-icon-* 无字形
      sass: {
        sassOptions: { charset: false },
      },
    },
  },
  pages: {
    index: {
      // 修改项目入口文件
      entry: "src/main.js",
      template: "public/index.html",
      filename: "index.html",
    },
  },
  configureWebpack: (config) => {
    // 库构建不改 @ 别名（默认指向 packages/，会劫持 demo）；demo 构建保持 @ -> src
    if (isLibBuild && config.resolve) {
      config.resolve.alias = {
        ...config.resolve.alias,
        "@": path.resolve(__dirname, "src"),
      };
    }
  },
  // 扩展webpack配置,使webpages加入编译
  chainWebpack: (config) => {
    if (isLibBuild) return;
    config.module
      .rule("js")
      .include.add(path.resolve(__dirname, "packages"))
      .end()
      .use("babel")
      .loader("babel-loader")
      .tap((options) => {
        return options;
      });
  },
});
