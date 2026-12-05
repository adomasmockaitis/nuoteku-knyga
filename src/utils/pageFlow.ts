/**
 * Nachrück-Layout je Seite: Blöcke bleiben an ihrer Buchposition, solange sie passen.
 * Wird ein Block höher als im Buch (längerer litauischer Text, andere Schrift), rücken alle
 * Blöcke darunter, die sich horizontal mit ihm überschneiden, nach unten. So überlappen
 * sich Texte nie. Passt die Seite danach nicht mehr, verkleinert der Aufrufer die Schrift.
 * Alle Werte relativ zur Seite (0..1).
 */
export interface FlowItem {
  id: string;
  kind: 'text' | 'image' | 'svg' | 'shape';
  x: number;
  y: number;
  w: number;
  h: number;
  /** tatsächliche Höhe (Text: gemessene Inhaltshöhe; sonst h) */
  actualH: number;
}

export interface FlowResult {
  top: Record<string, number>;
  height: Record<string, number>;
  bottom: number;
}

const MIN_GAP = 0.004;
const MAX_GAP = 0.02;

function overlapLen(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** inner liegt zum größten Teil in outer (Text auf Bild oder in Kasten) */
function inside(outer: FlowItem, inner: FlowItem): boolean {
  const area = inner.w * inner.h;
  if (area <= 0) return false;
  const ov =
    overlapLen(outer.x, outer.x + outer.w, inner.x, inner.x + inner.w) *
    overlapLen(outer.y, outer.y + outer.h, inner.y, inner.y + inner.h);
  return ov / area > 0.6 && outer.w * outer.h > area;
}

function xOverlaps(a: FlowItem, b: FlowItem): boolean {
  const ov = overlapLen(a.x, a.x + a.w, b.x, b.x + b.w);
  return ov > 0.25 * Math.min(a.w, b.w);
}

export function layoutFlow(items: FlowItem[]): FlowResult {
  const container = new Map<string, FlowItem>();
  for (const it of items) {
    if (it.kind !== 'text') continue;
    let best: FlowItem | undefined;
    for (const o of items) {
      if (o === it || o.kind === 'text') continue;
      if (inside(o, it) && (!best || o.w * o.h < best.w * best.h)) best = o;
    }
    if (best) container.set(it.id, best);
  }

  const order = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const top: Record<string, number> = {};
  const height: Record<string, number> = {};
  for (const it of items) height[it.id] = it.kind === 'text' ? it.actualH : it.h;

  const placed: FlowItem[] = [];
  for (const it of order) {
    const cont = container.get(it.id);
    let t = it.y;
    if (cont && top[cont.id] !== undefined) {
      t = it.y + (top[cont.id] - cont.y);
    }
    // Text auf Bildern bleibt fest am Bild; alles andere rückt unter höher gewordene Blöcke.
    if (!(cont && cont.kind !== 'shape')) {
      for (const p of placed) {
        if (p === cont) continue;
        const pc = container.get(p.id);
        if (pc && pc.kind !== 'shape' && pc !== cont) continue;
        if (!xOverlaps(p, it)) continue;
        const gap = Math.min(MAX_GAP, Math.max(MIN_GAP, it.y - (p.y + p.h)));
        t = Math.max(t, top[p.id] + height[p.id] + gap);
      }
    }
    top[it.id] = t;
    placed.push(it);
    // Kasten wächst mit seinem Inhalt
    if (cont && cont.kind === 'shape' && top[cont.id] !== undefined) {
      const pad = Math.min(0.02, Math.max(0, cont.y + cont.h - (it.y + it.h)));
      height[cont.id] = Math.max(height[cont.id], t + height[it.id] + pad - top[cont.id]);
    }
  }

  let bottom = 0;
  for (const it of items) bottom = Math.max(bottom, top[it.id] + height[it.id]);
  return { top, height, bottom };
}
