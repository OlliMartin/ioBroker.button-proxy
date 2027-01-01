import type { AdapterOptions } from '@iobroker/adapter-core';
import { Adapter } from '@iobroker/adapter-core';
import type { DetectOptions, PatternControl, Types } from '@iobroker/type-detector';
import ChannelDetector from '@iobroker/type-detector';

interface ButtonProfile {
    name: string;
    doublePressValue?: string;
    triplePressValue?: string;
    quadruplePressValue?: string;
    ignoreValues: string[];
}

interface ProxiedButton {
    id: string;
    profileName: string;
    namespace: string;
}

class ButtonProxyAdapter extends Adapter {
    private detector = new ChannelDetector();
    private proxiedButtons: ProxiedButton[] = [];
    private profiles: Record<string, ButtonProfile> = {};
    private wildcardMode = false;
    private pressTimers: Map<string, NodeJS.Timeout> = new Map();
    private pressCounts: Map<string, number> = new Map();

    constructor(options: Partial<AdapterOptions> = {}) {
        super({ ...options, name: 'button-proxy' });
        this.on('ready', this.onReady.bind(this));
        this.on('stateChange', this.onStateChange.bind(this));

        this.on('message', async obj => {
            if (obj.command === 'getNamespaces') {
                const objects = await this.getForeignObjectsAsync('*', 'state');
                const namespaces = new Set<string>();
                for (const id of Object.keys(objects)) {
                    const parts = id.split('.');
                    if (parts.length >= 2) {
                        namespaces.add(`${parts[0]}.${parts[1]}`);
                    }
                }
                this.sendTo(obj.from, obj.command, [...namespaces].sort(), obj.callback);
            }
        });

        this.on('unload', this.onUnload.bind(this));
    }

    private async onReady(): Promise<void> {
        await this.loadProfiles();
        await this.discoverAndSubscribeButtons();
    }

    private async loadProfiles(): Promise<void> {
        // Profiles come from jsonConfig (this.config.profiles)
        this.profiles = (this.config as any).profiles || {};
        if (!this.profiles.Hue) {
            this.profiles.Hue = {
                name: 'Hue',
                doublePressValue: 'double',
                triplePressValue: 'triple',
                quadruplePressValue: 'quadruple',
                ignoreValues: ['release', '0', 'false'],
            };
        }
    }

    private async discoverAndSubscribeButtons(): Promise<void> {
        const objects = await this.getForeignObjectsAsync('*', 'state');
        const keys = Object.keys(objects);
        const usedIds: string[] = [];

        const controls: PatternControl[] =
            this.detector.detect({
                objects,
                id: '',
                _keysOptional: keys,
                _usedIdsOptional: usedIds,
                allowedTypes: ['button'] as Types[],
            }) ?? [];

        const discoveredButtons: string[] = [];
        for (const control of controls || []) {
            const stateId = control.states.find(s => s.id)?.id;
            if (stateId) {
                discoveredButtons.push(stateId);
            }
        }

        // Filter by user opt-in and namespace filter from config
        const selectedNamespaces: string[] = (this.config as any).selectedNamespaces || [];
        const optInButtons: ProxiedButton[] = (this.config as any).proxiedButtons || [];

        this.proxiedButtons = optInButtons.filter(b => {
            const nsMatch = selectedNamespaces.length === 0 || selectedNamespaces.some(ns => b.id.startsWith(ns));
            return nsMatch && discoveredButtons.includes(b.id);
        });

        this.wildcardMode = this.proxiedButtons.length > 10;

        if (this.wildcardMode) {
            await this.subscribeForeignStatesAsync('*');
            this.log.info(`Wildcard mode active: ${this.proxiedButtons.length} buttons proxied`);
        } else {
            for (const btn of this.proxiedButtons) {
                await this.subscribeForeignStatesAsync(btn.id);
            }
            this.log.info(`Individual mode: ${this.proxiedButtons.length} buttons proxied`);
        }
    }

    private onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        if (!state || state.ack) {
            return;
        }

        const button = this.proxiedButtons.find(b => b.id === id);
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

    private async emitPress(button: ProxiedButton, profile: ButtonProfile, count: number): Promise<void> {
        let proxyValue: string | undefined;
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

        const proxyId = `${button.id.replace(/\./g, '_')}_proxy`;
        await this.setStateAsync(proxyId, proxyValue, true);
    }

    private onUnload(callback: () => void): void {
        try {
            // Clear all press timers
            for (const timer of this.pressTimers.values()) {
                clearTimeout(timer);
            }
            this.pressTimers.clear();
            this.pressCounts.clear();
        } catch {
            // ignore
        }
        callback();
    }
}

if (require.main !== module) {
    module.exports = (options: Partial<AdapterOptions>) => new ButtonProxyAdapter(options);
} else {
    new ButtonProxyAdapter();
}
