// A very small stand-in for the DOM, enough to run the page's render code in Node and catch
// reference errors and wrong data paths. It is not a browser and checks no layout.
class Node_ {
  constructor(tag, ns) { this.tagName = tag; this.namespaceURI = ns; this.nodeType = 1; this.children = []; this.attrs = {}; this.style = { setProperty(k, v) { this[k] = v; } }; this.listeners = {}; this.dataset = {}; this._text = ''; this.hidden = false; this.clientWidth = 800; this.parent = null; }
  get firstChild() { return this.children[0] || null; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  append(...kids) { for (const k of kids) { if (typeof k === 'string') { const t = new Text_(k); t.parent = this; this.children.push(t); } else { k.parent = this; this.children.push(k); } } }
  appendChild(k) { this.append(k); return k; }
  removeChild(k) { this.children = this.children.filter((c) => c !== k); return k; }
  replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); }
  remove() { if (this.parent) this.parent.removeChild(this); }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  dispatch(t, e = {}) { for (const f of this.listeners[t] || []) f({ preventDefault() {}, target: this, ...e }); }
  click() { this.dispatch('click'); }
  focus() {}
  select() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 20 }; }
  querySelector(sel) { return this._q(sel); }
  querySelectorAll() { return []; }
  _q(sel) { this._cache ||= {}; return (this._cache[sel] ||= new Node_('div')); }
  get classList() { const self = this; return { add: (c) => self.setAttribute('class', `${self.attrs.class || ''} ${c}`) }; }
  find(pred, out = []) { if (pred(this)) out.push(this); for (const c of this.children) if (c.find) c.find(pred, out); return out; }
}
class Text_ { constructor(t) { this.nodeType = 3; this._t = String(t); } get textContent() { return this._t; } }

export function installFakeDom(html) {
  const byId = new Map();
  for (const m of html.matchAll(/\sid="([^"]+)"/g)) { const n = new Node_('div'); n.setAttribute('id', m[1]); byId.set(m[1], n); }
  const doc = {
    createElement: (t) => new Node_(t), createElementNS: (ns, t) => new Node_(t, ns), createTextNode: (t) => new Text_(t),
    createDocumentFragment: () => new Node_('#fragment'), getElementById: (id) => byId.get(id) || null,
    querySelector: (s) => (s.startsWith('#') && !s.includes(' ') ? byId.get(s.slice(1)) : doc._qs(s)), querySelectorAll: () => [],
    _cache: {}, _qs(s) { return (this._cache[s] ||= new Node_('div')); },
    body: new Node_('body'), fonts: { load: async () => {} }, activeElement: null,
  };
  globalThis.document = doc;
  globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener() {}, dispatchEvent() {}, IntersectionObserver: undefined };
  globalThis.location = { origin: 'http://localhost:8803', pathname: '/', search: '', hash: '', host: 'localhost:8803' };
  globalThis.history = { pushState() {}, replaceState() {} };
  return { byId, doc };
}
export const text = (node) => node.textContent;
