import { describe, expect, it } from 'vitest';
import { keyRepeatStep, NavRepeatAccelerator } from './key-repeat';

describe('keyRepeatStep', () => {
  it('ramps the step as the held burst runs longer', () => {
    expect(keyRepeatStep(0)).toBe(1);
    expect(keyRepeatStep(699)).toBe(1);
    expect(keyRepeatStep(700)).toBe(3);
    expect(keyRepeatStep(1399)).toBe(3);
    expect(keyRepeatStep(1400)).toBe(6);
    expect(keyRepeatStep(2199)).toBe(6);
    expect(keyRepeatStep(2200)).toBe(12);
    expect(keyRepeatStep(10_000)).toBe(12);
  });
});

describe('NavRepeatAccelerator', () => {
  it('keeps one burst across firmware autorepeat gaps', () => {
    const accelerator = new NavRepeatAccelerator();
    const steps: number[] = [];
    for (let at = 1000; at <= 3200; at += 200) steps.push(accelerator.step('down', at));
    expect(steps).toEqual([1, 1, 1, 1, 3, 3, 3, 6, 6, 6, 6, 12]);
  });

  it('restarts the burst after a gap over the window or a direction change', () => {
    const accelerator = new NavRepeatAccelerator();
    for (const at of [1000, 1200, 1400, 1600]) accelerator.step('down', at);
    expect(accelerator.step('down', 1800)).toBe(3);
    expect(accelerator.step('down', 2100)).toBe(1);
    expect(accelerator.step('up', 2200)).toBe(1);
    expect(accelerator.step('up', 2900)).toBe(1);
  });

  it('reset forgets the burst', () => {
    const accelerator = new NavRepeatAccelerator();
    for (const at of [1000, 1200, 1400, 1600]) accelerator.step('down', at);
    expect(accelerator.step('down', 1800)).toBe(3);
    accelerator.reset();
    expect(accelerator.step('down', 1900)).toBe(1);
  });
});
