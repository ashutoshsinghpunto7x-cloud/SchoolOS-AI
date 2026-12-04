import { toHindi } from './translate';

// Translates the rendered page in place, so every screen is covered without
// touching each component. React keeps owning the nodes: only their text and a
// few label attributes change, never the structure.

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'] as const;

// Typed content and printed school documents stay exactly as written.
const SKIP = 'script, style, noscript, code, pre, textarea, [contenteditable="true"], [translate="no"], [data-no-translate]';

interface Swap {
  original: string;
  shown: string;
}

export function startHindiTranslation(root: HTMLElement = document.body): () => void {
  const texts = new Map<Text, Swap>();
  const attrs = new Map<Element, Map<string, Swap>>();

  const skipped = (el: Element | null) => !el || el.closest(SKIP) !== null;

  function translateTextNode(node: Text) {
    const value = node.nodeValue ?? '';
    if (texts.get(node)?.shown === value) return; // our own write
    const parent = node.parentElement;
    if (skipped(parent)) return;
    // An <option> without a value attribute submits its text, so leave it.
    if (parent instanceof HTMLOptionElement && !parent.hasAttribute('value')) return;
    const shown = toHindi(value);
    if (shown === value) {
      texts.delete(node);
      return;
    }
    texts.set(node, { original: value, shown });
    node.nodeValue = shown;
  }

  function translateAttr(el: Element, name: string) {
    const value = el.getAttribute(name);
    if (value === null) return;
    if (attrs.get(el)?.get(name)?.shown === value) return;
    // A textarea's placeholder is UI text even though its content is not.
    if (skipped(el.tagName === 'TEXTAREA' ? el.parentElement : el)) return;
    const shown = toHindi(value);
    if (shown === value) return;
    const forElement = attrs.get(el) ?? new Map<string, Swap>();
    forElement.set(name, { original: value, shown });
    attrs.set(el, forElement);
    el.setAttribute(name, shown);
  }

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      translateTextNode(node as Text);
      return;
    }
    if (!(node instanceof Element)) return;
    ATTRS.forEach((name) => translateAttr(node, name));
    node.childNodes.forEach(walk);
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') translateTextNode(record.target as Text);
      else if (record.type === 'attributes') translateAttr(record.target as Element, record.attributeName!);
      else record.addedNodes.forEach(walk);
    }
  });

  const observe = () =>
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });

  function restore() {
    observer.disconnect();
    texts.forEach((swap, node) => {
      if (node.nodeValue === swap.shown) node.nodeValue = swap.original;
    });
    attrs.forEach((forElement, el) => {
      forElement.forEach((swap, name) => {
        if (el.getAttribute(name) === swap.shown) el.setAttribute(name, swap.original);
      });
    });
    texts.clear();
    attrs.clear();
  }

  function apply() {
    walk(root);
    observe();
  }

  // Report cards, receipts and passes print in the school's own wording.
  window.addEventListener('beforeprint', restore);
  window.addEventListener('afterprint', apply);
  const previousLang = document.documentElement.lang;
  document.documentElement.lang = 'hi';
  apply();

  // Drop bookkeeping for nodes React has removed, so long sessions don't grow.
  const sweep = window.setInterval(() => {
    texts.forEach((_, node) => { if (!node.isConnected) texts.delete(node); });
    attrs.forEach((_, el) => { if (!el.isConnected) attrs.delete(el); });
  }, 30_000);

  return () => {
    window.clearInterval(sweep);
    window.removeEventListener('beforeprint', restore);
    window.removeEventListener('afterprint', apply);
    restore();
    document.documentElement.lang = previousLang;
  };
}
