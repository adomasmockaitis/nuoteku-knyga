import type { DrawingLabel, Language } from '../types/book';

const UNSAFE_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
]);

function isUnsafeUri(value: string): boolean {
  const normalized = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  );
}

export function sanitizeAndLocalizeSvg(
  rawSvg: string,
  labels: DrawingLabel[] | undefined,
  lang: Language,
  translateLabels: boolean
): string {
  if (!rawSvg.trim() || typeof DOMParser === 'undefined') {
    return '';
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    return '';
  }

  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    return '';
  }

  // Remove unsafe elements
  const allElements = [...root.querySelectorAll('*')];
  for (const el of allElements) {
    if (UNSAFE_TAGS.has(el.tagName.toLowerCase())) {
      el.remove();
    }
  }

  const labelMap = new Map<string, DrawingLabel>();
  for (const label of labels ?? []) {
    labelMap.set(label.id, label);
  }

  // Strip event handlers & unsafe URIs, sanitize <style>, and fill data-label placeholders
  const cleanElements = [root, ...root.querySelectorAll('*')];
  for (const el of cleanElements) {
    const attrs = [...el.attributes];
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'href' || name === 'xlink:href' || name === 'src') {
        if (isUnsafeUri(attr.value)) {
          el.removeAttribute(attr.name);
        }
      }
    }

    if (el.tagName.toLowerCase() === 'style' && el.textContent) {
      const css = el.textContent;
      if (/@import|javascript:|expression\s*\(|url\s*\(\s*['"]?\s*https?:/i.test(css)) {
        el.textContent = '';
      }
    }

    const labelId = el.getAttribute('data-label');
    if (labelId) {
      const entry = labelMap.get(labelId);
      if (entry) {
        el.textContent = lang === 'lt' && translateLabels ? entry.lt : entry.de;
      }
    }
  }

  root.setAttribute('width', '100%');
  root.setAttribute('height', '100%');

  return new XMLSerializer().serializeToString(root);
}
