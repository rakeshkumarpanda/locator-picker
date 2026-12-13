import { normalizeText } from './dom';

/** Implicit ARIA role of an element, close to what Playwright's getByRole uses. */
export function getRole(el: Element): string | null {
  const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0];
  if (explicit) return explicit;

  const tag = el.tagName.toLowerCase();
  switch (tag) {
    case 'a':
    case 'area':
      return el.hasAttribute('href') ? 'link' : null;
    case 'button':
      return 'button';
    case 'input': {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'search') return el.hasAttribute('list') ? 'combobox' : 'searchbox';
      if (type === 'hidden' || type === 'file' || type === 'color' || type === 'password') return null;
      if (['email', 'tel', 'text', 'url', ''].includes(type)) return el.hasAttribute('list') ? 'combobox' : 'textbox';
      return 'textbox';
    }
    case 'textarea':
      return 'textbox';
    case 'select':
      return el.hasAttribute('multiple') || Number(el.getAttribute('size')) > 1 ? 'listbox' : 'combobox';
    case 'option':
      return 'option';
    case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
      return 'heading';
    case 'img':
      return el.getAttribute('alt') === '' ? 'presentation' : 'img';
    case 'ul': case 'ol': case 'menu':
      return 'list';
    case 'li':
      return 'listitem';
    case 'nav':
      return 'navigation';
    case 'main':
      return 'main';
    case 'header':
      return 'banner';
    case 'footer':
      return 'contentinfo';
    case 'aside':
      return 'complementary';
    case 'article':
      return 'article';
    case 'dialog':
      return 'dialog';
    case 'table':
      return 'table';
    case 'tr':
      return 'row';
    case 'td':
      return 'cell';
    case 'th':
      return 'columnheader';
    case 'progress':
      return 'progressbar';
    case 'form':
      return hasLabelAttr(el) ? 'form' : null;
    case 'section':
      return hasLabelAttr(el) ? 'region' : null;
    default:
      return null;
  }
}

function hasLabelAttr(el: Element): boolean {
  return Boolean(el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby')?.trim() || el.getAttribute('title')?.trim());
}

const NAME_FROM_CONTENT = new Set([
  'button', 'link', 'heading', 'cell', 'columnheader', 'rowheader', 'checkbox', 'radio',
  'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'tab', 'treeitem', 'switch', 'tooltip', 'listitem', 'row',
]);

/** Text of the label elements tied to a form control. */
export function getLabelText(el: Element): string {
  const doc = el.ownerDocument;
  const parts: string[] = [];
  const id = el.getAttribute('id');
  if (id) {
    doc.querySelectorAll('label').forEach((label) => {
      if (label.getAttribute('for') === id) parts.push(normalizeText(label.textContent));
    });
  }
  const wrapping = el.closest('label');
  if (wrapping) parts.push(normalizeText(wrapping.textContent));
  return normalizeText(parts.join(' '));
}

/** Simplified accessible name: aria-labelledby, aria-label, label, alt, value, content, title, placeholder. */
export function getAccessibleName(el: Element): string {
  const doc = el.ownerDocument;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => normalizeText(doc.getElementById(id)?.textContent))
      .filter(Boolean)
      .join(' ');
    if (text) return text;
  }
  const ariaLabel = normalizeText(el.getAttribute('aria-label'));
  if (ariaLabel) return ariaLabel;

  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'input' && ['button', 'submit', 'reset'].includes(type)) {
      const value = normalizeText(el.getAttribute('value'));
      if (value) return value;
      return type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : '';
    }
    if (tag === 'input' && type === 'image') {
      return normalizeText(el.getAttribute('alt')) || normalizeText(el.getAttribute('value'));
    }
    const label = getLabelText(el);
    if (label) return label;
    return normalizeText(el.getAttribute('title')) || normalizeText(el.getAttribute('placeholder'));
  }
  if (tag === 'img' || tag === 'area') {
    const alt = normalizeText(el.getAttribute('alt'));
    if (alt) return alt;
  }
  const role = getRole(el);
  if (role && NAME_FROM_CONTENT.has(role)) {
    const text = normalizeText((el as HTMLElement).innerText ?? el.textContent);
    if (text) return text;
  }
  return normalizeText(el.getAttribute('title'));
}
