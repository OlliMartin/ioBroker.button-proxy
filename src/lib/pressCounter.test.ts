import { strict as assert } from 'node:assert';

import { PressCounter } from './pressCounter';
import { buildProfiles, type ProxyValue } from './profile';

function setup(triple = ''): { counter: PressCounter<number>; out: ProxyValue[]; expire: () => void } {
    const profile = buildProfiles(
        [{ name: 'p', windowMs: 500, ignore: '1000, 1001' }],
        [{ profile: 'p', value: '1002', double: '1012', triple, quadruple: '' }],
    ).get('p')!;
    const out: ProxyValue[] = [];
    let timer: (() => void) | undefined;
    const counter = new PressCounter<number>(profile, value => out.push(value), {
        set: callback => {
            timer = callback;
            return 1;
        },
        clear: () => (timer = undefined),
    });
    return { counter, out, expire: () => timer?.() };
}

describe('PressCounter', () => {
    it('writes a single press after the window', () => {
        const { counter, out, expire } = setup();
        counter.push(1002, 0);
        assert.deepEqual(out, []);
        expire();
        assert.deepEqual(out, [1002]);
    });

    it('emits the highest configured level at once and skips ignored values', () => {
        const { counter, out } = setup();
        [1000, 1002, 1000, 1002].forEach((value, i) => counter.push(value, i * 10));
        assert.deepEqual(out, [1012]);
    });

    it('waits for a triple press if one is configured', () => {
        const { counter, out, expire } = setup('1022');
        counter.push(1002, 0);
        counter.push(1002, 100);
        assert.deepEqual(out, []);
        expire();
        counter.push(1002, 1000);
        counter.push(1002, 1100);
        counter.push(1002, 1200);
        assert.deepEqual(out, [1012, 1022]);
    });

    it('keeps the order when a long press follows', () => {
        const { counter, out } = setup();
        counter.push(1002, 0);
        counter.push(1003, 10);
        assert.deepEqual(out, [1002, 1003]);
    });
});
