/**
 * Schriften werden je Zeichenbereich (latin, latin-ext …) und Schnitt erst bei Bedarf geladen.
 * Litauische Zeichen (ą, č, ę, ė, į, š, ų, ū, ž) liegen in latin-ext und kommen daher später.
 * Jede abgeschlossene Ladung erhöht die Version, damit Seiten neu vermessen werden.
 */
import { useSyncExternalStore } from 'react';

let version = 0;
const listeners = new Set<() => void>();

function bump() {
  version += 1;
  for (const l of listeners) l();
}

const SAMPLE = 'AaZz ÄÖÜäöüß ĄČĘĖĮŠŲŪŽąčęėįšųūž „“–';
const FACES = ['400 1em Barlow', 'italic 400 1em Barlow', '500 1em Barlow', '600 1em Barlow', '700 1em Barlow'];

if (typeof document !== 'undefined' && document.fonts) {
  document.fonts.addEventListener?.('loadingdone', bump);
  // Alle Schnitte samt litauischer Zeichen sofort anfordern, nicht erst beim ersten Auftreten.
  Promise.all(FACES.map((f) => document.fonts.load(f, SAMPLE).catch(() => [])))
    .then(() => document.fonts.ready)
    .then(bump);
}

export function getFontVersion(): number {
  return version;
}

export function useFontVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => 0
  );
}
