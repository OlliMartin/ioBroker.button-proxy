"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var import_adapter_core = require("@iobroker/adapter-core");
var import_type_detector = __toESM(require("@iobroker/type-detector"));
class ButtonProxyAdapter extends import_adapter_core.Adapter {
  detector = new import_type_detector.default();
  proxiedButtons = [];
  profiles = {};
  wildcardMode = false;
  pressTimers = /* @__PURE__ */ new Map();
  pressCounts = /* @__PURE__ */ new Map();
  constructor(options = {}) {
    super({ ...options, name: "button-proxy" });
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", this.onStateChange.bind(this));
    this.on("message", async (obj) => {
      if (obj.command === "getNamespaces") {
        const objects = await this.getForeignObjectsAsync("*", "state");
        const namespaces = /* @__PURE__ */ new Set();
        for (const id of Object.keys(objects)) {
          const parts = id.split(".");
          if (parts.length >= 2) {
            namespaces.add(`${parts[0]}.${parts[1]}`);
          }
        }
        this.sendTo(obj.from, obj.command, [...namespaces].sort(), obj.callback);
      }
    });
    this.on("unload", this.onUnload.bind(this));
  }
  async onReady() {
    await this.loadProfiles();
    await this.discoverAndSubscribeButtons();
  }
  async loadProfiles() {
    this.profiles = this.config.profiles || {};
    if (!this.profiles.Hue) {
      this.profiles.Hue = {
        name: "Hue",
        doublePressValue: "double",
        triplePressValue: "triple",
        quadruplePressValue: "quadruple",
        ignoreValues: ["release", "0", "false"]
      };
    }
  }
  async discoverAndSubscribeButtons() {
    const objects = await this.getForeignObjectsAsync("*", "state");
    const keys = Object.keys(objects);
    const usedIds = [];
    const controls = this.detector.detect({
      objects,
      id: "",
      _keysOptional: keys,
      _usedIdsOptional: usedIds,
      allowedTypes: ["button"]
    }) ?? [];
    const discoveredButtons = [];
    for (const control of controls || []) {
      const stateId = control.states.find((s) => s.id)?.id;
      if (stateId) {
        discoveredButtons.push(stateId);
      }
    }
    const selectedNamespaces = this.config.selectedNamespaces || [];
    const optInButtons = this.config.proxiedButtons || [];
    this.proxiedButtons = optInButtons.filter((b) => {
      const nsMatch = selectedNamespaces.length === 0 || selectedNamespaces.some((ns) => b.id.startsWith(ns));
      return nsMatch && discoveredButtons.includes(b.id);
    });
    this.wildcardMode = this.proxiedButtons.length > 10;
    if (this.wildcardMode) {
      await this.subscribeForeignStatesAsync("*");
      this.log.info(`Wildcard mode active: ${this.proxiedButtons.length} buttons proxied`);
    } else {
      for (const btn of this.proxiedButtons) {
        await this.subscribeForeignStatesAsync(btn.id);
      }
      this.log.info(`Individual mode: ${this.proxiedButtons.length} buttons proxied`);
    }
  }
  onStateChange(id, state) {
    if (!state || state.ack) {
      return;
    }
    const button = this.proxiedButtons.find((b) => b.id === id);
    if (!button) {
      return;
    }
    const profile = this.profiles[button.profileName];
    if (!profile) {
      return;
    }
    const value = String(state.val);
    if (profile.ignoreValues.includes(value)) {
      return;
    }
    const count = (this.pressCounts.get(id) || 0) + 1;
    this.pressCounts.set(id, count);
    if (this.pressTimers.has(id)) {
      clearTimeout(this.pressTimers.get(id));
    }
    const timer = setTimeout(() => {
      this.emitPress(button, profile, count);
      this.pressCounts.delete(id);
      this.pressTimers.delete(id);
    }, 350);
    this.pressTimers.set(id, timer);
  }
  async emitPress(button, profile, count) {
    let proxyValue;
    if (count === 2) {
      proxyValue = profile.doublePressValue;
    } else if (count === 3) {
      proxyValue = profile.triplePressValue;
    } else if (count >= 4) {
      proxyValue = profile.quadruplePressValue;
    }
    if (!proxyValue) {
      return;
    }
    const proxyId = `${button.id.replace(/\./g, "_")}_proxy`;
    await this.setStateAsync(proxyId, proxyValue, true);
  }
  onUnload(callback) {
    try {
      for (const timer of this.pressTimers.values()) {
        clearTimeout(timer);
      }
      this.pressTimers.clear();
      this.pressCounts.clear();
    } catch {
    }
    callback();
  }
}
if (require.main !== module) {
  module.exports = (options) => new ButtonProxyAdapter(options);
} else {
  new ButtonProxyAdapter();
}
//# sourceMappingURL=main.js.map
