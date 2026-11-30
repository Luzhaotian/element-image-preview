import defaultLang from "./lang/zh-CN";
import Vue from "vue";
import Format from "./format";

/** 深合并纯对象，extra 优先；替代幻影依赖 deepmerge */
function mergeLocale(base, extra) {
  if (extra == null) return base;
  const out = Object.assign({}, base);
  Object.keys(extra).forEach((key) => {
    const b = out[key];
    const e = extra[key];
    if (b && e && typeof b === "object" && typeof e === "object" && !Array.isArray(e)) {
      out[key] = mergeLocale(b, e);
    } else if (e !== undefined) {
      out[key] = e;
    }
  });
  return out;
}

const format = Format(Vue);
let lang = defaultLang;
let merged = false;
let i18nHandler = function () {
  const vuei18n = Object.getPrototypeOf(this || Vue).$t;
  if (typeof vuei18n === "function" && !!Vue.locale) {
    if (!merged) {
      merged = true;
      Vue.locale(Vue.config.lang, mergeLocale(lang, Vue.locale(Vue.config.lang) || {}));
    }
    return vuei18n.apply(this, arguments);
  }
};

export const t = function (path, options) {
  let value = i18nHandler.apply(this, arguments);
  if (value !== null && value !== undefined) return value;

  const array = path.split(".");
  let current = lang;

  for (let i = 0, j = array.length; i < j; i++) {
    const property = array[i];
    value = current[property];
    if (i === j - 1) return format(value, options);
    if (!value) return "";
    current = value;
  }
  return "";
};

export const use = function (l) {
  lang = l || lang;
};

export const i18n = function (fn) {
  i18nHandler = fn || i18nHandler;
};

export default { use, t, i18n };
