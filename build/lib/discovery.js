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
var discovery_exports = {};
__export(discovery_exports, {
  findButtons: () => findButtons,
  namespaceOf: () => namespaceOf
});
module.exports = __toCommonJS(discovery_exports);
var import_type_detector = require("@iobroker/type-detector");
function textOf(name) {
  return (typeof name === "object" ? name.en : name) ?? "";
}
function namespaceOf(id) {
  return id.split(".").slice(0, 2).join(".");
}
function detectKind(detector, objects, id) {
  const common = objects[id].common;
  if (common.type === "boolean" && common.role?.startsWith("button")) {
    const control = detector.detect({ objects, id, allowedTypes: [import_type_detector.Types.button, import_type_detector.Types.buttonSensor] })?.[0];
    return control?.type;
  }
  return common.type === "number" && id.endsWith(".buttonevent") ? "buttonEvent" : void 0;
}
function findButtons(objects) {
  const detector = new import_type_detector.ChannelDetector();
  const buttons = [];
  for (const [id, obj] of Object.entries(objects)) {
    if (obj.type !== "state") {
      continue;
    }
    const kind = detectKind(detector, objects, id);
    if (kind) {
      const parent = objects[id.substring(0, id.lastIndexOf("."))];
      const name = [textOf(parent?.common.name), textOf(obj.common.name)].filter((v) => v).join(" / ");
      buttons.push({ id, namespace: namespaceOf(id), name: name || id, kind });
    }
  }
  return buttons.sort((a, b) => a.id.localeCompare(b.id));
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  findButtons,
  namespaceOf
});
//# sourceMappingURL=discovery.js.map
