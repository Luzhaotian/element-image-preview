<template>
  <transition name="viewer-fade">
    <div
      tabindex="-1"
      ref="el-image-viewer__wrapper"
      class="el-image-viewer__wrapper"
      :style="{ 'z-index': viewerZIndex }"
    >
      <div
        class="el-image-viewer__mask"
        :class="previewMaskClass"
        :style="previewMaskStyle"
        @click.self="handleMaskClick"
      ></div>
      <!-- CLOSE -->
      <span class="el-image-viewer__btn el-image-viewer__close" @click="hide">
        <i class="el-icon-close"></i>
      </span>
      <!-- ARROW -->
      <template v-if="!isSingle">
        <span
          class="el-image-viewer__btn el-image-viewer__prev"
          :class="{ 'is-disabled': !infinite && isFirst }"
          @click="prev"
        >
          <i class="el-icon-arrow-left" />
        </span>
        <span
          class="el-image-viewer__btn el-image-viewer__next"
          :class="{ 'is-disabled': !infinite && isLast }"
          @click="next"
        >
          <i class="el-icon-arrow-right" />
        </span>
      </template>
      <!-- ACTIONS（仅图片页：PDF 已栅格化为图片，与图片一致） -->
      <div
        v-if="currentKind === 'image' && !currentItem.pending"
        class="el-image-viewer__btn el-image-viewer__actions"
      >
        <div class="el-image-viewer__actions__inner">
          <i class="el-icon-zoom-out" @click="handleActions('zoomOut')"></i>
          <i class="el-icon-zoom-in" @click="handleActions('zoomIn')"></i>
          <i class="el-image-viewer__actions__divider"></i>
          <i :class="mode.icon" @click="toggleMode"></i>
          <i class="el-image-viewer__actions__divider"></i>
          <i class="el-icon-refresh-left" @click="handleActions('anticlocelise')"></i>
          <i class="el-icon-refresh-right" @click="handleActions('clocelise')"></i>
        </div>
      </div>
      <!-- CANVAS -->
      <div class="el-image-viewer__canvas">
        <div v-if="currentItem.pending" class="el-image-viewer__raster-loading">
          {{ t("el.image.pdfRasterLoading") }}
        </div>
        <template v-else>
          <img
            v-if="currentKind === 'image'"
            ref="img"
            class="el-image-viewer__img"
            :class="previewImageClass"
            :key="'img-' + index"
            :src="currentItem.src"
            :style="mergedImgStyle"
            referrerpolicy="no-referrer"
            @load="handleImgLoad"
            @error="handleImgError"
            @mousedown="handleMouseDown"
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd"
            @touchcancel="handleTouchEnd"
          />
          <div v-else class="el-image-viewer__unknown">
            {{ unknownText }}
          </div>
        </template>
      </div>
    </div>
  </transition>
</template>

<script>
import { on, off } from "../src/utils/dom.js";
import { rafThrottle } from "../src/utils/util.js";
import { PopupManager } from "../src/utils/popup/index.js";
import Locale from "../src/mixins/locale.js";
import {
  inferPreviewKind,
  PREVIEW_KIND,
  imageMimeFromMagic,
} from "../src/utils/preview-kind.js";
import { getPdfRenderer } from "../src/utils/pdf-provider.js";

const Mode = {
  CONTAIN: {
    name: "contain",
    icon: "el-icon-full-screen",
  },
  ORIGINAL: {
    name: "original",
    icon: "el-icon-c-scale-to-original",
  },
};

/** 组件内部保留的样式键：用户自定义样式不得覆盖，以免破坏缩放/拖拽 */
const RESERVED_STYLE_KEYS = ["transform", "transition", "margin-left", "margin-top"];

function cssTextToObject(cssText) {
  const probe = document.createElement("div");
  probe.style.cssText = String(cssText);
  const out = {};
  for (let i = 0; i < probe.style.length; i++) {
    const prop = probe.style[i];
    out[prop] = probe.style.getPropertyValue(prop);
  }
  return out;
}

function normalizeStyleObject(style) {
  if (style == null) return null;
  if (typeof style === "string") return cssTextToObject(style);
  if (Array.isArray(style)) {
    return style.reduce((acc, s) => Object.assign(acc, normalizeStyleObject(s)), {});
  }
  return style;
}

export default {
  name: "lztElImageViewer",

  mixins: [Locale],

  props: {
    urlList: {
      type: Array,
      default: () => [],
    },
    /** 与 urlList 下标对齐，取 'image' | 'pdf'；无法从流/链接推断时必须传入 */
    previewTypes: {
      type: Array,
      default: () => [],
    },
    zIndex: {
      type: Number,
      default: 2000,
    },
    onSwitch: {
      type: Function,
      default: () => {},
    },
    onClose: {
      type: Function,
      default: () => {},
    },
    initialIndex: {
      type: Number,
      default: 0,
    },
    appendToBody: {
      type: Boolean,
      default: true,
    },
    maskClosable: {
      type: Boolean,
      default: true,
    },
    /** 为 true 时首尾循环；为 false 时在第一页禁止上一张、最后一页不能下一张（适合多页 PDF） */
    infinite: {
      type: Boolean,
      default: false,
    },
    /** 遮罩层额外 class（与主题类名并存） */
    previewMaskClass: {
      type: [String, Array, Object],
      default: null,
    },
    /** 遮罩层额外 style（字符串或对象） */
    previewMaskStyle: {
      type: [String, Object],
      default: null,
    },
    /** 预览大图额外 class（与 el-image-viewer__img 并存） */
    previewImageClass: {
      type: [String, Array, Object],
      default: null,
    },
    /**
     * 预览大图额外 style。内部保留 transform / transition / margin-left / margin-top，
     * 无论对象还是字符串形式均以组件内部为准；建议只写边框、圆角、阴影等装饰样式。
     */
    previewImageStyle: {
      type: [String, Object],
      default: null,
    },
  },

  data() {
    return {
      index: 0,
      loading: false,
      mode: Mode.CONTAIN,
      transform: {
        scale: 1,
        deg: 0,
        offsetX: 0,
        offsetY: 0,
        enableTransition: false,
      },
      /** 扁平列表：PDF 多页展开为多张图片；未渲染完成的 PDF 为 pending 占位项 */
      flatItems: [],
      revokeUrlList: [],
      rebuildSeq: 0,
      /** 渲染序号变化后中断后台 PDF 队列 */
      suppressIndexWatch: false,
      viewerZIndex: this.zIndex || 2000,
    };
  },
  computed: {
    isSingle() {
      return this.flatItems.length <= 1;
    },
    isFirst() {
      return this.index === 0;
    },
    isLast() {
      return this.index >= this.flatItems.length - 1;
    },
    currentItem() {
      return (
        this.flatItems[this.index] || {
          kind: PREVIEW_KIND.UNKNOWN,
          src: "",
          pending: false,
        }
      );
    },
    currentKind() {
      return this.currentItem.kind;
    },
    unknownText() {
      const m = this.currentItem.message;
      if (m) return m;
      return this.t("el.image.previewTypeUnknown");
    },
    imgStyle() {
      const { scale, deg, offsetX, offsetY, enableTransition } = this.transform;
      const style = {
        transform: `scale(${scale}) rotate(${deg}deg)`,
        transition: enableTransition ? "transform .3s" : "",
        "margin-left": `${offsetX}px`,
        "margin-top": `${offsetY}px`,
      };
      if (this.mode === Mode.CONTAIN) {
        style.maxWidth = style.maxHeight = "100%";
      }
      return style;
    },
    /** 用户自定义样式 + 内部 transform；保留键始终以内部为准（对象与字符串形式行为一致） */
    mergedImgStyle() {
      const internal = this.imgStyle;
      const extra = normalizeStyleObject(this.previewImageStyle);
      if (!extra) return internal;
      const safeExtra = {};
      Object.keys(extra).forEach((key) => {
        if (RESERVED_STYLE_KEYS.indexOf(key) === -1) {
          safeExtra[key] = extra[key];
        }
      });
      return Object.assign({}, safeExtra, internal);
    },
  },
  watch: {
    urlList: {
      deep: true,
      immediate: true,
      handler() {
        this.rebuildFlatItems();
      },
    },
    previewTypes: {
      deep: true,
      handler() {
        this.rebuildFlatItems();
      },
    },
    initialIndex() {
      // 起始下标变化只需重映射，不必重新栅格化 PDF
      this.applyInitialIndex();
    },
    index: {
      handler: function (val) {
        if (this.suppressIndexWatch) {
          this.suppressIndexWatch = false;
          return;
        }
        this.reset();
        this.onSwitch(val);
      },
    },
    currentItem() {
      this.$nextTick(() => {
        this.syncLoadingState();
      });
    },
  },
  created() {
    // 只取一次，避免 computed 反复调用 nextZIndex 使全局计数器膨胀
    const nextZIndex = PopupManager.nextZIndex();
    this.viewerZIndex = this.zIndex > nextZIndex ? this.zIndex : nextZIndex;
  },
  methods: {
    rebuildFlatItems() {
      const seq = ++this.rebuildSeq;
      const list = this.urlList || [];
      const hints = this.previewTypes || [];
      const freshUrls = [];
      const flat = [];

      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        let hint = hints[i];
        if (hint !== "image" && hint !== "pdf") hint = null;
        const kind = hint || inferPreviewKind(item);

        if (kind !== PREVIEW_KIND.IMAGE && kind !== PREVIEW_KIND.PDF) {
          console.error(
            "[lzt-element-image-preview] 无法识别预览项类型（索引 " +
              i +
              '）。请为 preview-types 传入 "image" 或 "pdf"，或为该项设置 { type: "pdf"|"image" }。'
          );
          flat.push({
            kind: PREVIEW_KIND.UNKNOWN,
            src: "",
            pending: false,
            listIdx: i,
            key: "u-" + i,
          });
          continue;
        }

        if (kind === PREVIEW_KIND.IMAGE) {
          flat.push({
            kind: PREVIEW_KIND.IMAGE,
            src: this.createDisplaySrc(item, freshUrls),
            pending: false,
            listIdx: i,
            key: "img-" + i,
          });
          continue;
        }

        // PDF：先放占位项，立即展示已有内容，后台按页展开
        flat.push({
          kind: PREVIEW_KIND.PDF,
          src: "",
          pending: true,
          listIdx: i,
          key: "pdfp-" + i,
        });
      }

      const prevRevoke = this.revokeUrlList;
      this.flatItems = flat;
      this.revokeUrlList = freshUrls;
      prevRevoke.forEach((u) => this.revokeUrl(u));

      this.applyInitialIndex();
      this.$nextTick(() => this.syncLoadingState());

      this.processPendingPdfs(seq);
    },
    async processPendingPdfs(seq) {
      const list = this.urlList || [];
      const renderer = getPdfRenderer();
      const pending = [];
      for (let i = 0; i < list.length; i++) {
        if (this.findPlaceholder(i) !== -1) pending.push(i);
      }
      // 目标项优先渲染，用户最先看到要点开的那一页
      const target = this.targetListIdx();
      const pendingIdxs =
        pending.indexOf(target) === -1
          ? pending
          : [target, ...pending.filter((i) => i !== target)];

      for (const listIdx of pendingIdxs) {
        if (seq !== this.rebuildSeq) return;
        const placeholderIdx = this.findPlaceholder(listIdx);
        if (placeholderIdx === -1) continue;

        if (!renderer) {
          this.replaceWithUnknown(placeholderIdx, listIdx, this.noRendererMessage());
          continue;
        }

        const pageUrls = [];
        try {
          // 渲染结果经 pageUrls 收集器逐页返回，便于取消时精确 revoke
          await renderer(list[listIdx], pageUrls, {
            scale: 1.35,
            timeoutMs: 180000,
            shouldCancel: () => seq !== this.rebuildSeq,
          });
          if (seq !== this.rebuildSeq) {
            pageUrls.forEach((u) => this.revokeUrl(u));
            return;
          }
        } catch (err) {
          pageUrls.forEach((u) => this.revokeUrl(u));
          if (seq !== this.rebuildSeq) return;
          console.error("[lzt-element-image-preview] PDF 栅格化失败", err);
          const pIdx = this.findPlaceholder(listIdx);
          if (pIdx !== -1) {
            this.replaceWithUnknown(
              pIdx,
              listIdx,
              this.t("el.image.pdfRenderFail") +
                (err && err.message ? " (" + err.message + ")" : "")
            );
          }
          continue;
        }

        const pIdx = this.findPlaceholder(listIdx);
        if (pIdx === -1) {
          pageUrls.forEach((u) => this.revokeUrl(u));
          continue;
        }
        this.revokeUrlList.push(...pageUrls);

        if (!pageUrls.length) {
          this.replaceWithUnknown(pIdx, listIdx, this.t("el.image.pdfRenderFail"));
          continue;
        }

        const pages = pageUrls.map((src, pi) => ({
          kind: PREVIEW_KIND.IMAGE,
          src,
          pending: false,
          listIdx,
          key: "pdf-" + listIdx + "-" + pi,
        }));
        // 占位项替换为首页，其余页插在其后；当前位置在占位之后则整体平移
        const shift = pages.length - 1;
        if (shift > 0 && this.index > pIdx) {
          this.suppressIndexWatch = true;
        }
        this.flatItems.splice(pIdx, 1, ...pages);
        if (shift > 0 && this.index > pIdx) {
          this.index = this.index + shift;
        }
      }
    },
    targetListIdx() {
      const list = this.urlList || [];
      const raw = Number(this.initialIndex);
      const start = Number.isFinite(raw) && raw >= 0 ? raw : 0;
      return Math.min(start, Math.max(0, list.length - 1));
    },
    applyInitialIndex() {
      const target = this.targetListIdx();
      const found = this.flatItems.findIndex((it) => it.listIdx === target);
      const flat = found === -1 ? 0 : found;
      this.index = Math.min(flat, Math.max(0, this.flatItems.length - 1));
    },
    findPlaceholder(listIdx) {
      return this.flatItems.findIndex((it) => it.listIdx === listIdx && it.pending);
    },
    replaceWithUnknown(idx, listIdx, message) {
      this.flatItems.splice(idx, 1, {
        kind: PREVIEW_KIND.UNKNOWN,
        src: "",
        pending: false,
        listIdx,
        key: "pdf-err-" + listIdx,
        message,
      });
    },
    noRendererMessage() {
      return (
        this.t("el.image.pdfNoRenderer") ||
        "PDF rendering unavailable: use the full bundle or register window.__LZT_PDF_RENDER__."
      );
    },
    createDisplaySrc(rawEntry, revokeInto) {
      let entry = rawEntry;
      if (
        entry &&
        typeof entry === "object" &&
        !(entry instanceof Blob) &&
        !(entry instanceof ArrayBuffer) &&
        !ArrayBuffer.isView(entry)
      ) {
        if (entry.src != null) entry = entry.src;
        else if (entry.url != null) entry = entry.url;
        else if (entry.blob != null) entry = entry.blob;
      }
      if (entry == null) return "";
      if (typeof entry === "string") return entry;
      if (entry instanceof Blob) {
        const u = URL.createObjectURL(entry);
        revokeInto.push(u);
        return u;
      }
      if (entry instanceof ArrayBuffer || ArrayBuffer.isView(entry)) {
        const ab =
          entry instanceof ArrayBuffer
            ? entry
            : entry.buffer.slice(entry.byteOffset, entry.byteOffset + entry.byteLength);
        const mime = imageMimeFromMagic(ab);
        const u = URL.createObjectURL(new Blob([ab], { type: mime }));
        revokeInto.push(u);
        return u;
      }
      return "";
    },
    revokeUrl(u) {
      try {
        URL.revokeObjectURL(u);
      } catch (e) {
        /* noop */
      }
    },
    revokeBlobUrls() {
      (this.revokeUrlList || []).forEach((u) => this.revokeUrl(u));
      this.revokeUrlList = [];
    },
    syncLoadingState() {
      if (this.currentItem.pending) {
        this.loading = true;
        return;
      }
      if (this.currentKind === "image") {
        const $img = this.$refs.img;
        this.loading = $img ? !$img.complete : true;
      } else {
        this.loading = false;
      }
    },
    hide() {
      this.deviceSupportUninstall();
      this.onClose();
    },
    deviceSupportInstall() {
      this._keyDownHandler = (e) => {
        e.stopPropagation();
        const keyCode = e.keyCode;
        switch (keyCode) {
          case 27:
            this.hide();
            break;
          case 32:
            this.toggleMode();
            break;
          case 37:
            this.prev();
            break;
          case 38:
            this.handleActions("zoomIn");
            break;
          case 39:
            this.next();
            break;
          case 40:
            this.handleActions("zoomOut");
            break;
        }
      };
      this._mouseWheelHandler = rafThrottle((e) => {
        // 统一使用标准 wheel 事件；deltaMode 不影响方向判断
        const delta = typeof e.deltaY === "number" ? -e.deltaY : e.wheelDelta;
        if (delta > 0) {
          this.handleActions("zoomIn", {
            zoomRate: 0.015,
            enableTransition: false,
          });
        } else if (delta < 0) {
          this.handleActions("zoomOut", {
            zoomRate: 0.015,
            enableTransition: false,
          });
        }
      });
      on(document, "keydown", this._keyDownHandler);
      on(window, "wheel", this._mouseWheelHandler, { passive: true });
    },
    deviceSupportUninstall() {
      if (!this._keyDownHandler && !this._mouseWheelHandler) return;
      off(document, "keydown", this._keyDownHandler);
      off(window, "wheel", this._mouseWheelHandler);
      this._keyDownHandler = null;
      this._mouseWheelHandler = null;
    },
    handleImgLoad() {
      this.loading = false;
    },
    handleImgError(e) {
      this.loading = false;
      e.target.alt = this.t("el.image.error");
    },
    handleMouseDown(e) {
      if (this.currentKind !== "image" || this.loading || e.button !== 0) return;

      const { offsetX, offsetY } = this.transform;
      const startX = e.pageX;
      const startY = e.pageY;
      this._dragHandler = rafThrottle((ev) => {
        this.transform.offsetX = offsetX + ev.pageX - startX;
        this.transform.offsetY = offsetY + ev.pageY - startY;
      });
      const stopDrag = () => {
        off(document, "mousemove", this._dragHandler);
        off(document, "mouseup", stopDrag);
      };
      on(document, "mousemove", this._dragHandler);
      on(document, "mouseup", stopDrag);

      e.preventDefault();
    },
    touchDistance(touches) {
      const dx = touches[0].pageX - touches[1].pageX;
      const dy = touches[0].pageY - touches[1].pageY;
      return Math.sqrt(dx * dx + dy * dy);
    },
    handleTouchStart(e) {
      if (this.currentKind !== "image" || this.loading) return;
      const t = e.touches;
      if (t.length === 1) {
        this._touchPan = {
          x: t[0].pageX,
          y: t[0].pageY,
          ox: this.transform.offsetX,
          oy: this.transform.offsetY,
        };
        this._touchPinch = null;
      } else if (t.length >= 2) {
        this._touchPinch = {
          dist: this.touchDistance(t),
          scale: this.transform.scale,
        };
        this._touchPan = null;
      }
    },
    handleTouchMove(e) {
      if (this.currentKind !== "image") return;
      const t = e.touches;
      if (this._touchPinch && t.length >= 2) {
        const d = this.touchDistance(t);
        if (this._touchPinch.dist > 0 && d > 0) {
          const scale = Math.max(
            0.2,
            parseFloat(
              (this._touchPinch.scale * (d / this._touchPinch.dist)).toFixed(3)
            )
          );
          this.transform.scale = scale;
          this.transform.enableTransition = false;
        }
        e.preventDefault();
      } else if (this._touchPan && t.length === 1) {
        this.transform.offsetX = this._touchPan.ox + t[0].pageX - this._touchPan.x;
        this.transform.offsetY = this._touchPan.oy + t[0].pageY - this._touchPan.y;
        this.transform.enableTransition = false;
        e.preventDefault();
      }
    },
    handleTouchEnd(e) {
      const t = e.touches;
      if (!t || t.length === 0) {
        this._touchPan = null;
        this._touchPinch = null;
      } else if (t.length === 1) {
        // 双指抬起一指：以剩余手指继续平移，避免跳变
        this._touchPinch = null;
        this._touchPan = {
          x: t[0].pageX,
          y: t[0].pageY,
          ox: this.transform.offsetX,
          oy: this.transform.offsetY,
        };
      }
    },
    handleMaskClick() {
      if (this.maskClosable) {
        this.hide();
      }
    },
    reset() {
      this.transform = {
        scale: 1,
        deg: 0,
        offsetX: 0,
        offsetY: 0,
        enableTransition: false,
      };
    },
    toggleMode() {
      if (this.currentKind !== "image" || this.loading || this.currentItem.pending)
        return;

      const modeNames = Object.keys(Mode);
      const modeValues = Object.values(Mode);
      const idx = modeValues.indexOf(this.mode);
      const nextIndex = (idx + 1) % modeNames.length;
      this.mode = Mode[modeNames[nextIndex]];
      this.reset();
    },
    prev() {
      const len = this.flatItems.length;
      if (!len) return;
      if (this.infinite) {
        this.index = (this.index - 1 + len) % len;
        return;
      }
      if (this.isFirst) return;
      this.index = this.index - 1;
    },
    next() {
      const len = this.flatItems.length;
      if (!len) return;
      if (this.infinite) {
        this.index = (this.index + 1) % len;
        return;
      }
      if (this.isLast) return;
      this.index = this.index + 1;
    },
    handleActions(action, options = {}) {
      if (this.currentKind !== "image" || this.loading || this.currentItem.pending)
        return;
      const { zoomRate, rotateDeg, enableTransition } = {
        zoomRate: 0.2,
        rotateDeg: 90,
        enableTransition: true,
        ...options,
      };
      const { transform } = this;
      switch (action) {
        case "zoomOut":
          if (transform.scale > 0.2) {
            transform.scale = parseFloat((transform.scale - zoomRate).toFixed(3));
          }
          break;
        case "zoomIn":
          transform.scale = parseFloat((transform.scale + zoomRate).toFixed(3));
          break;
        case "clocelise":
          transform.deg += rotateDeg;
          break;
        case "anticlocelise":
          transform.deg -= rotateDeg;
          break;
      }
      transform.enableTransition = enableTransition;
    },
  },
  mounted() {
    this.deviceSupportInstall();
    if (this.appendToBody) {
      document.body.appendChild(this.$el);
    }
    this.$refs["el-image-viewer__wrapper"].focus();
  },
  destroyed() {
    this.deviceSupportUninstall();
    this.revokeBlobUrls();
    if (this.appendToBody && this.$el && this.$el.parentNode) {
      this.$el.parentNode.removeChild(this.$el);
    }
  },
};
</script>

<style>
/* 遮罩 / 画布 / 按钮：主题里 btn 与 canvas 同为 z-index:1 且 canvas 在 DOM 后，会盖住关闭与箭头 */
.el-image-viewer__mask {
  z-index: 0;
}
.el-image-viewer__canvas {
  position: relative;
  z-index: 1;
}
.el-image-viewer__btn {
  z-index: 2;
}
.el-image-viewer__raster-loading {
  position: relative;
  z-index: 1;
  color: #fff;
  font-size: 14px;
  padding: 24px;
  text-align: center;
}
.el-image-viewer__unknown {
  position: relative;
  z-index: 1;
  color: #fff;
  padding: 24px;
  max-width: 480px;
  text-align: center;
  line-height: 1.6;
  font-size: 14px;
}
</style>
