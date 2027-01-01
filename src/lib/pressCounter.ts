import type { Profile, ProxyValue } from './profile';

/** Timer functions, injected for tests */
export interface Timers<T> {
    /**
     * Starts a timer
     *
     * @param callback - Called on expiry
     * @param ms - Delay
     */
    set(callback: () => void, ms: number): T;
    /**
     * Cancels a timer
     *
     * @param handle - Timer to cancel
     */
    clear(handle: T): void;
}

interface Pending<T> {
    value: ProxyValue;
    levels: Map<number, ProxyValue>;
    count: number;
    ts: number;
    timer?: T;
}

/** Counts the presses of one button and decides what is written to its proxy state */
export class PressCounter<T> {
    private pending?: Pending<T>;

    /**
     * Creates a counter
     *
     * @param profile - Button profile
     * @param write - Writes the proxy state
     * @param timers - Timer functions
     */
    public constructor(
        private readonly profile: Profile,
        private readonly write: (value: ProxyValue) => void,
        private readonly timers: Timers<T>,
    ) {}

    /**
     * Handles one incoming value
     *
     * @param value - Source value
     * @param ts - Timestamp of the state
     */
    public push(value: ProxyValue, ts: number): void {
        const key = String(value);
        if (this.profile.ignore.has(key)) {
            return;
        }

        const levels = this.profile.mappings.get(key);
        if (!levels) {
            // e.g. a long press: forward immediately, but keep the order of events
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

        // nothing higher is configured, so there is nothing to wait for
        if (pending.count >= Math.max(...levels.keys())) {
            this.flush();
        } else {
            pending.timer = this.timers.set(() => this.flush(), this.profile.windowMs);
        }
    }

    /** Drops a waiting press */
    public stop(): void {
        this.stopTimer();
        this.pending = undefined;
    }

    private stopTimer(): void {
        if (this.pending?.timer !== undefined) {
            this.timers.clear(this.pending.timer);
        }
    }

    private flush(): void {
        const pending = this.pending;
        if (!pending) {
            return;
        }
        this.stop();

        const mapped = pending.levels.get(pending.count);
        if (mapped !== undefined) {
            this.write(mapped);
        } else {
            // no mapping for this count: these were separate presses
            for (let i = 0; i < pending.count; i++) {
                this.write(pending.value);
            }
        }
    }
}
