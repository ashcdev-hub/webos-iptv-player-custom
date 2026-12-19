// Rows moved per Up/Down press while a direction is held. A fresh press
// moves one row; the longer the same direction keeps repeating (the
// firmware's key autorepeat, gaps well under the burst window), the
// larger each repeat's step grows.
const BURST_GAP_MS = 250;

export function keyRepeatStep(elapsedMs: number): number {
  if (elapsedMs < 700) return 1;
  if (elapsedMs < 1400) return 3;
  if (elapsedMs < 2200) return 6;
  return 12;
}

export class NavRepeatAccelerator {
  private action = '';
  private firstAt = 0;
  private lastAt = 0;

  step(action: 'up' | 'down', now = Date.now()): number {
    if (this.action !== action || now - this.lastAt > BURST_GAP_MS) {
      this.action = action;
      this.firstAt = now;
    }
    this.lastAt = now;
    return keyRepeatStep(now - this.firstAt);
  }

  reset(): void {
    this.action = '';
    this.firstAt = 0;
    this.lastAt = 0;
  }
}
