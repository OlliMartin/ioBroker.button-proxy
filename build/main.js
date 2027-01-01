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
var utils = __toESM(require("@iobroker/adapter-core"));
var import_discovery = require("./lib/discovery");
var import_pressCounter = require("./lib/pressCounter");
var import_profile = require("./lib/profile");
const MAX_SINGLE_SUBSCRIPTIONS = 10;
class ButtonProxy extends utils.Adapter {
  proxies = /* @__PURE__ */ new Map();
  constructor(options = {}) {
    super({ ...options, name: "button-proxy" });
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", this.onStateChange.bind(this));
    this.on("message", this.onMessage.bind(this));
    this.on("unload", this.onUnload.bind(this));
  }
  async onReady() {
    const profiles = (0, import_profile.buildProfiles)(this.config.profiles ?? [], this.config.mappings ?? []);
    const wanted = /* @__PURE__ */ new Set();
    for (const row of this.config.buttons ?? []) {
      if (!row.enabled || !row.id) {
        continue;
      }
      const profile = profiles.get(row.profile);
      const source = await this.getForeignObjectAsync(row.id);
      if (!profile || source?.type !== "state" || row.id.startsWith(`${this.namespace}.`)) {
        this.log.warn(`Skipping "${row.id}": check that the state exists and profile "${row.profile}" too`);
        continue;
      }
      const target = `buttons.${row.id.replace(this.FORBIDDEN_CHARS, "_").replace(/\./g, "_")}`;
      wanted.add(`${this.namespace}.${target}`);
      await this.extendObjectAsync(target, {
        type: "state",
        common: { name: row.id, type: "mixed", role: "value", read: true, write: false },
        native: { source: row.id }
      });
      this.proxies.set(row.id, {
        // writable buttons are pressed by commands, read-only ones report confirmed values
        ack: !source.common.write,
        counter: new import_pressCounter.PressCounter(profile, (value) => this.writeProxy(target, value), {
          set: (callback, ms) => this.setTimeout(callback, ms),
          clear: (handle) => this.clearTimeout(handle)
        })
      });
    }
    await this.removeObsoleteStates(wanted);
    if (this.proxies.size > MAX_SINGLE_SUBSCRIPTIONS) {
      await this.subscribeForeignStatesAsync("*");
    } else {
      for (const id of this.proxies.keys()) {
        await this.subscribeForeignStatesAsync(id);
      }
    }
    this.log.info(`Proxying ${this.proxies.size} button(s)`);
  }
  async removeObsoleteStates(wanted) {
    const own = await this.getAdapterObjectsAsync();
    for (const id of Object.keys(own)) {
      if (id.startsWith(`${this.namespace}.buttons.`) && !wanted.has(id)) {
        await this.delForeignObjectAsync(id);
      }
    }
  }
  writeProxy(id, value) {
    this.setState(id, { val: value, ack: true }).catch(
      (error) => this.log.error(`Cannot write ${id}: ${error.message}`)
    );
  }
  onStateChange(id, state) {
    const proxy = this.proxies.get(id);
    if (!proxy || !state || state.ack !== proxy.ack || state.val === null) {
      return;
    }
    this.log.debug(`${id}: ${state.val} @ ${state.ts}`);
    proxy.counter.push(state.val, state.ts);
  }
  async discover() {
    const objects = {};
    for (const type of ["device", "channel", "state"]) {
      Object.assign(objects, await this.getForeignObjectsAsync("*", type));
    }
    return (0, import_discovery.findButtons)(objects).filter((button) => !button.id.startsWith(`${this.namespace}.`));
  }
  /**
   * Answers the settings page and admin
   *
   * @param obj - Message
   */
  async onMessage(obj) {
    if (!obj.callback) {
      return;
    }
    if (obj.command === "getStateUsages") {
      const { ids } = obj.message ?? {};
      this.sendTo(obj.from, obj.command, { version: 1, usages: this.stateUsages(ids) }, obj.callback);
      return;
    }
    const data = obj.message ?? {};
    let options = [];
    try {
      if (obj.command === "getNamespaces") {
        const namespaces = new Set((await this.discover()).map((button) => button.namespace));
        options = [...namespaces].map((value) => ({ value, label: value }));
      } else if (obj.command === "getButtons") {
        const filter = data.namespaces ?? [];
        options = (await this.discover()).filter((button) => !filter.length || filter.includes(button.namespace)).map(({ id, name, kind }) => ({ value: id, label: `${name} [${kind}] (${id})` }));
      } else if (obj.command === "getProfiles") {
        const profiles = data.profiles ?? this.config.profiles ?? [];
        options = profiles.flatMap(({ name }) => name ? [{ value: name, label: name }] : []);
      }
    } catch (error) {
      this.log.error(`Cannot answer "${obj.command}": ${error.message}`);
    }
    this.sendTo(obj.from, obj.command, options, obj.callback);
  }
  /**
   * Tells admin which foreign states this instance uses
   *
   * @param ids - Only these IDs
   */
  stateUsages(ids) {
    return (this.config.buttons ?? []).filter((row) => row.id && (!ids || ids.includes(row.id))).map((row) => ({
      id: row.id,
      access: ["read", "trigger"],
      where: [`Proxied button (profile "${row.profile}")`],
      active: row.enabled
    }));
  }
  onUnload(callback) {
    try {
      this.proxies.forEach((proxy) => proxy.counter.stop());
    } finally {
      callback();
    }
  }
}
if (require.main !== module) {
  module.exports = (options) => new ButtonProxy(options);
} else {
  (() => new ButtonProxy())();
}
//# sourceMappingURL=main.js.map
