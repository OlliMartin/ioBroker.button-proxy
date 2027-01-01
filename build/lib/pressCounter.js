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
var pressCounter_exports = {};
__export(pressCounter_exports, {
  PressCounter: () => PressCounter
});
module.exports = __toCommonJS(pressCounter_exports);
class PressCounter {
  /**
   * Creates a counter
   *
   * @param profile - Button profile
   * @param write - Writes the proxy state
   * @param timers - Timer functions
   */
  constructor(profile, write, timers) {
    this.profile = profile;
    this.write = write;
    this.timers = timers;
  }
  profile;
  write;
  timers;
  pending;
  /**
   * Handles one incoming value
   *
   * @param value - Source value
   * @param ts - Timestamp of the state
   */
  push(value, ts) {
    const key = String(value);
    if (this.profile.ignore.has(key)) {
      return;
    }
    const levels = this.profile.mappings.get(key);
    if (!levels) {
      this.flush();
      this.write(value);
      return;
    }
    let pending = this.pending;
    if (pending && String(pending.value) === key && ts - pending.ts <= this.profile.windowMs) {
      this.stopTimer();
      pending.count++;
      pending.ts = ts;
    } else {
      this.flush();
      pending = this.pending = { value, levels, count: 1, ts };
    }
    if (pending.count >= Math.max(...levels.keys())) {
      this.flush();
    } else {
      pending.timer = this.timers.set(() => this.flush(), this.profile.windowMs);
    }
  }
  /** Drops a waiting press */
  stop() {
    this.stopTimer();
    this.pending = void 0;
  }
  stopTimer() {
    if (this.pending?.timer !== void 0) {
      this.timers.clear(this.pending.timer);
    }
  }
  flush() {
    const pending = this.pending;
    if (!pending) {
      return;
    }
    this.stop();
    const mapped = pending.levels.get(pending.count);
    if (mapped !== void 0) {
      this.write(mapped);
    } else {
      for (let i = 0; i < pending.count; i++) {
        this.write(pending.value);
      }
    }
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  PressCounter
});
//# sourceMappingURL=pressCounter.js.map
