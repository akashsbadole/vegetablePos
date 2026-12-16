/**
 * Electronic weighing-scale parsing + optional Web Serial (Chrome/Edge desktop) reader.
 * Pure parsing is exported for unit tests; browser serial APIs are feature-detected.
 */

export interface ScaleReading { grams: number; stable: boolean }

/**
 * Parse one scale frame. Supports common formats:
 *  - "ST,GS,+  1.250kg" / "ST,GS,+  500.0 g" / "US,NT,+0.125kg" (stable / unstable)
 *  - "= 1.250 kg" / "WT: 0.750kg" / "+001.250" / "1.250"
 * Unitless values are treated as kilograms when < 1000 and grams otherwise.
 * Returns null for non-weight frames (headers, zeros, noise).
 */
export function parseScaleFrame(frame: string): ScaleReading | null {
  const raw = frame.replace(/\0/g, '').trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (/\b(?:OVER|OL|ERR|ERROR|CAL|ZERO|MENU)\b/.test(upper)) return null;
  const stable = !/\b(?:US|UNSTABLE)\b/.test(upper);
  // Drop leading status tokens like "ST,GS," / "US,NT," and = / WT: prefixes.
  let body = upper.replace(/^(?:(?:ST|US|GS|NT|OL|WT|NET|GROSS)\s*,\s*)+/, '').replace(/^[=:]\s*/, '').replace(/^WT\s*[:]\s*/, '');
  const m = body.match(/[+-]?\s*\d+(?:\.\d+)?/);
  if (!m) return null;
  body = body.slice(m.index ?? 0);
  const numMatch = body.match(/^([+-]?)\s*(\d+(?:\.\d+)?)\s*(KG|G)?/);
  if (!numMatch) return null;
  if (numMatch[1] === '-') return null;
  const value = parseFloat(numMatch[2]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = numMatch[3];
  let grams: number;
  if (unit === 'KG') grams = Math.round(value * 1000);
  else if (unit === 'G') grams = Math.round(value);
  else grams = Math.round(value < 1000 ? value * 1000 : value);
  if (grams <= 0 || grams > 500_000) return null;
  return { grams, stable };
}

/** Incremental line accumulator for chunked serial reads. */
export class ScaleBuffer {
  private buf = '';

  push(chunk: string): ScaleReading[] {
    this.buf += chunk;
    const out: ScaleReading[] = [];
    const lines = this.buf.split(/[\r\n]+/);
    this.buf = lines.pop() ?? '';
    if (this.buf.length > 256) this.buf = this.buf.slice(-256);
    for (const line of lines) {
      const r = parseScaleFrame(line);
      if (r) out.push(r);
    }
    // Some scales omit newlines entirely: parse a single complete frame if it ends with a unit.
    if (out.length === 0 && /(?:KG|G)\s*$/i.test(this.buf)) {
      const r = parseScaleFrame(this.buf);
      if (r) { out.push(r); this.buf = ''; }
    }
    return out;
  }

  reset(): void { this.buf = ''; }
}

interface SerialPortLike {
  open(opts: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable?: ReadableStream<Uint8Array> | null;
}
interface SerialLike {
  requestPort(opts?: { filters?: unknown[] }): Promise<SerialPortLike>;
}
type NavigatorWithSerial = Navigator & { serial?: SerialLike };

export const getSerial = (): SerialLike | null => {
  if (typeof navigator === 'undefined') return null;
  return (navigator as NavigatorWithSerial).serial ?? null;
};

export const scaleSupported = (): boolean => !!getSerial();

export interface ScaleConnection { close(): Promise<void> }

/**
 * Request a serial port and stream stable readings to `onReading`.
 * Falls back with a clear error when Web Serial is unavailable or permission is denied.
 */
export async function connectScale(
  baudRate: number, onReading: (r: ScaleReading) => void, onError?: (msg: string) => void,
): Promise<ScaleConnection> {
  const serial = getSerial();
  if (!serial) throw new Error('Electronic scale needs Chrome or Edge on desktop (Web Serial). Use the keypad instead.');
  let port: SerialPortLike;
  try {
    port = await serial.requestPort();
    await port.open({ baudRate: baudRate || 9600 });
  } catch (e) {
    throw new Error(e instanceof DOMException && e.name === 'NotFoundError' ? 'No scale selected.' : 'Could not open the scale port — close other software using it and retry.');
  }
  const buffer = new ScaleBuffer();
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    try { await port.close(); } catch { /* already closed */ }
  };
  void (async () => {
    try {
      if (!port.readable) return;
      const reader = port.readable.getReader();
      const dec = new TextDecoder();
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        for (const r of buffer.push(dec.decode(value, { stream: true }))) onReading(r);
      }
      try { reader.releaseLock(); } catch { /* ignore */ }
    } catch {
      if (!closed) onError?.('Scale disconnected.');
    }
  })();
  return { close };
}
