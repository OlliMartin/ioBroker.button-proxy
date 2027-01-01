import { ChannelDetector, Types } from '@iobroker/type-detector';

/** A button state that can be proxied */
export interface Button {
    /** State ID */
    id: string;
    /** Adapter instance, e.g. hue.0 */
    namespace: string;
    /** Readable name */
    name: string;
    /** How the button was detected */
    kind: 'button' | 'buttonSensor' | 'buttonEvent';
}

function textOf(name: ioBroker.StringOrTranslated | undefined): string {
    return (typeof name === 'object' ? name.en : name) ?? '';
}

/**
 * Returns the adapter instance part of an ID
 *
 * @param id - State ID
 */
export function namespaceOf(id: string): string {
    return id.split('.').slice(0, 2).join('.');
}

function detectKind(
    detector: ChannelDetector,
    objects: Record<string, ioBroker.Object>,
    id: string,
): Button['kind'] | undefined {
    const common = objects[id].common as ioBroker.StateCommon;

    // cheap pre-filter: both type-detector button patterns need a boolean with a button role
    if (common.type === 'boolean' && common.role?.startsWith('button')) {
        const control = detector.detect({ objects, id, allowedTypes: [Types.button, Types.buttonSensor] })?.[0];
        return control?.type as Button['kind'] | undefined;
    }

    // type-detector does not know numeric event codes, e.g. hue.0.<switch>.buttonevent (role "state")
    return common.type === 'number' && id.endsWith('.buttonevent') ? 'buttonEvent' : undefined;
}

/**
 * Finds all button states
 *
 * @param objects - Device, channel and state objects
 */
export function findButtons(objects: Record<string, ioBroker.Object>): Button[] {
    const detector = new ChannelDetector();
    const buttons: Button[] = [];

    for (const [id, obj] of Object.entries(objects)) {
        if (obj.type !== 'state') {
            continue;
        }
        const kind = detectKind(detector, objects, id);
        if (kind) {
            const parent = objects[id.substring(0, id.lastIndexOf('.'))];
            const name = [textOf(parent?.common.name), textOf(obj.common.name)].filter(v => v).join(' / ');
            buttons.push({ id, namespace: namespaceOf(id), name: name || id, kind });
        }
    }

    return buttons.sort((a, b) => a.id.localeCompare(b.id));
}
