"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var profile_exports = {};
__export(profile_exports, {
  buildProfiles: () => buildProfiles,
  parseValue: () => parseValue
});
module.exports = __toCommonJS(profile_exports);
function parseValue(text) {
  if (text === "true" || text === "false") {
    return text === "true";
  }
  return Number.isNaN(Number(text)) ? text : Number(text);
}
function buildProfiles(profiles, mappings) {
  const result = /* @__PURE__ */ new Map();
  for (const { name, windowMs, ignore } of profiles) {
    result.set(name, {
      windowMs: Math.min(Math.max(Number(windowMs) || 1200, 50), 1e4),
      ignore: new Set(
        String(ignore ?? "").split(",").map((v) => v.trim()).filter((v) => v)
      ),
      mappings: /* @__PURE__ */ new Map()
    });
  }
  for (const row of mappings) {
    const levels = /* @__PURE__ */ new Map();
    [row.double, row.triple, row.quadruple].forEach((raw, index) => {
      const text = String(raw ?? "").trim();
      if (text) {
        levels.set(index + 2, parseValue(text));
      }
    });
    if (levels.size) {
      result.get(row.profile)?.mappings.set(String(row.value).trim(), levels);
    }
  }
  return result;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  buildProfiles,
  parseValue
});
//# sourceMappingURL=profile.js.map
