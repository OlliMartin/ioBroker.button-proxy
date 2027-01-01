import { strict as assert } from 'node:assert';

import { findButtons } from './discovery';

function state(type: ioBroker.CommonType, role: string): ioBroker.Object {
    return { _id: '', type: 'state', common: { name: 's', type, role, read: true, write: false }, native: {} };
}

describe('findButtons', () => {
    it('finds boolean buttons and numeric Hue button events, but nothing else', () => {
        const found = findButtons({
            'a.0.ch.press': state('boolean', 'button.press'),
            'hue.0.dial.buttonevent': state('number', 'state'),
            'hue.0.dial.battery': state('number', 'value.battery'),
        });
        assert.deepEqual(
            found.map(b => [b.id, b.kind]),
            [
                ['a.0.ch.press', 'buttonSensor'],
                ['hue.0.dial.buttonevent', 'buttonEvent'],
            ],
        );
    });
});
