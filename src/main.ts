import * as utils from '@iobroker/adapter-core';

import { type Button, findButtons } from './lib/discovery';
import { PressCounter } from './lib/pressCounter';
import { buildProfiles, type ProxyValue } from './lib/profile';

/** Above this number of buttons, one subscription for all states is cheaper than one per state */
const MAX_SINGLE_SUBSCRIPTIONS = 10;

interface Proxy {
    /** Only state changes with this ack flag count as a press */
    ack: boolean;
    counter: PressCounter<ioBroker.Timeout | undefined>;
}

class ButtonProxy extends utils.Adapter {
    private readonly proxies = new Map<string, Proxy>();

    public constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({ ...options, name: 'button-proxy' });
        this.on('ready', this.onReady.bind(this));
        this.on('stateChange', this.onStateChange.bind(this));
        this.on('message', this.onMessage.bind(this));
        this.on('unload', this.onUnload.bind(this));
    }

    private async onReady(): Promise<void> {
        const profiles = buildProfiles(this.config.profiles ?? [], this.config.mappings ?? []);
        const wanted = new Set<string>();

        for (const row of this.config.buttons ?? []) {
            if (!row.enabled || !row.id) {
                continue;
            }
            const profile = profiles.get(row.profile);
            const source = await this.getForeignObjectAsync(row.id);
            if (!profile || source?.type !== 'state' || row.id.startsWith(`${this.namespace}.`)) {
                this.log.warn(`Skipping "${row.id}": check that the state exists and profile "${row.profile}" too`);
                continue;
            }

            const target = `buttons.${row.id.replace(this.FORBIDDEN_CHARS, '_').replace(/\./g, '_')}`;
            wanted.add(`${this.namespace}.${target}`);
            await this.extendObjectAsync(target, {
                type: 'state',
                common: { name: row.id, type: 'mixed', role: 'value', read: true, write: false },
                native: { source: row.id },
            });

            this.proxies.set(row.id, {
                // writable buttons are pressed by commands, read-only ones report confirmed values
                ack: !source.common.write,
                counter: new PressCounter(profile, value => this.writeProxy(target, value), {
                    set: (callback, ms) => this.setTimeout(callback, ms),
                    clear: handle => this.clearTimeout(handle),
                }),
            });
        }

        await this.removeObsoleteStates(wanted);

        if (this.proxies.size > MAX_SINGLE_SUBSCRIPTIONS) {
            await this.subscribeForeignStatesAsync('*');
        } else {
            for (const id of this.proxies.keys()) {
                await this.subscribeForeignStatesAsync(id);
            }
        }
        this.log.info(`Proxying ${this.proxies.size} button(s)`);
    }

    private async removeObsoleteStates(wanted: Set<string>): Promise<void> {
        const own = await this.getAdapterObjectsAsync();
        for (const id of Object.keys(own)) {
            if (id.startsWith(`${this.namespace}.buttons.`) && !wanted.has(id)) {
                await this.delForeignObjectAsync(id);
            }
        }
    }

    private writeProxy(id: string, value: ProxyValue): void {
        // intentionally not setStateChanged: two single presses carry the same value
        this.setState(id, { val: value, ack: true }).catch((error: Error) =>
            this.log.error(`Cannot write ${id}: ${error.message}`),
        );
    }

    private onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        const proxy = this.proxies.get(id);
        if (!proxy || !state || state.ack !== proxy.ack || state.val === null) {
            return;
        }
        this.log.debug(`${id}: ${state.val} @ ${state.ts}`);
        proxy.counter.push(state.val, state.ts);
    }

    private async discover(): Promise<Button[]> {
        const objects: Record<string, ioBroker.Object> = {};
        for (const type of ['device', 'channel', 'state'] as const) {
            Object.assign(objects, await this.getForeignObjectsAsync('*', type));
        }
        return findButtons(objects).filter(button => !button.id.startsWith(`${this.namespace}.`));
    }

    /**
     * Answers the settings page and admin
     *
     * @param obj - Message
     */
    private async onMessage(obj: ioBroker.Message): Promise<void> {
        if (!obj.callback) {
            return;
        }
        if (obj.command === 'getStateUsages') {
            const { ids } = (obj.message ?? {}) as { ids?: string[] };
            this.sendTo(obj.from, obj.command, { version: 1, usages: this.stateUsages(ids) }, obj.callback);
            return;
        }
        const data = (obj.message ?? {}) as { namespaces?: string[]; profiles?: { name?: string }[] };
        let options: { value: string; label: string }[] = [];

        try {
            if (obj.command === 'getNamespaces') {
                const namespaces = new Set((await this.discover()).map(button => button.namespace));
                options = [...namespaces].map(value => ({ value, label: value }));
            } else if (obj.command === 'getButtons') {
                const filter = data.namespaces ?? [];
                options = (await this.discover())
                    .filter(button => !filter.length || filter.includes(button.namespace))
                    .map(({ id, name, kind }) => ({ value: id, label: `${name} [${kind}] (${id})` }));
            } else if (obj.command === 'getProfiles') {
                const profiles = data.profiles ?? this.config.profiles ?? [];
                options = profiles.flatMap(({ name }) => (name ? [{ value: name, label: name }] : []));
            }
        } catch (error) {
            this.log.error(`Cannot answer "${obj.command}": ${(error as Error).message}`);
        }
        this.sendTo(obj.from, obj.command, options, obj.callback);
    }

    /**
     * Tells admin which foreign states this instance uses
     *
     * @param ids - Only these IDs
     */
    private stateUsages(ids?: string[]): ioBroker.StateUsage[] {
        return (this.config.buttons ?? [])
            .filter(row => row.id && (!ids || ids.includes(row.id)))
            .map(row => ({
                id: row.id,
                access: ['read', 'trigger'],
                where: [`Proxied button (profile "${row.profile}")`],
                active: row.enabled,
            }));
    }

    private onUnload(callback: () => void): void {
        try {
            this.proxies.forEach(proxy => proxy.counter.stop());
        } finally {
            callback();
        }
    }
}

if (require.main !== module) {
    module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new ButtonProxy(options);
} else {
    (() => new ButtonProxy())();
}
