export type ProxyValue = string | number | boolean;

/** Settings of one button profile */
export interface Profile {
    /** Maximum gap between two presses */
    windowMs: number;
    /** Values that are never proxied */
    ignore: Set<string>;
    /** Incoming value -> press count (2..4) -> value written to the proxy */
    mappings: Map<string, Map<number, ProxyValue>>;
}

/**
 * Converts a text from the configuration into a state value
 *
 * @param text - Configured text
 */
export function parseValue(text: string): ProxyValue {
    if (text === 'true' || text === 'false') {
        return text === 'true';
    }
    return Number.isNaN(Number(text)) ? text : Number(text);
}

/**
 * Builds the profiles from the configuration
 *
 * @param profiles - Profile rows
 * @param mappings - Mapping rows
 */
export function buildProfiles(
    profiles: ioBroker.AdapterConfig['profiles'],
    mappings: ioBroker.AdapterConfig['mappings'],
): Map<string, Profile> {
    const result = new Map<string, Profile>();

    for (const { name, windowMs, ignore } of profiles) {
        result.set(name, {
            windowMs: Math.min(Math.max(Number(windowMs) || 1200, 50), 10000),
            ignore: new Set(
                String(ignore ?? '')
                    .split(',')
                    .map(v => v.trim())
                    .filter(v => v),
            ),
            mappings: new Map(),
        });
    }

    for (const row of mappings) {
        const levels = new Map<number, ProxyValue>();
        [row.double, row.triple, row.quadruple].forEach((raw, index) => {
            const text = String(raw ?? '').trim();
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
