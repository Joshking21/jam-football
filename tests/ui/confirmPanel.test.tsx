import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react';
import { ConfirmPanel } from '@/ui/components/ConfirmPanel';
import { Modal } from '@/ui/components/Modal';

/**
 * Minimal DOM environment for React 18 createRoot + capture/bubble event testing
 * in Vitest's Node runner (zero external DOM dependencies).
 */
class MiniEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  target: any = null;
  currentTarget: any = null;
  _stopped = false;
  _immediateStopped = false;
  key?: string;
  shiftKey?: boolean;

  constructor(type: string, init: Record<string, any> = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = init.cancelable !== false;
    Object.assign(this, init);
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this._stopped = true;
  }
  stopImmediatePropagation() {
    this._stopped = true;
    this._immediateStopped = true;
  }
}

type ListenerRec = { fn: (e: any) => void; capture: boolean };

class MiniTarget {
  _listeners = new Map<string, ListenerRec[]>();

  addEventListener(type: string, fn: (e: any) => void, options?: boolean | { capture?: boolean }) {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this._listeners.get(type) ?? [];
    list.push({ fn, capture });
    this._listeners.set(type, list);
  }

  removeEventListener(
    type: string,
    fn: (e: any) => void,
    options?: boolean | { capture?: boolean },
  ) {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this._listeners.get(type);
    if (!list) return;
    this._listeners.set(
      type,
      list.filter((l) => !(l.fn === fn && l.capture === capture)),
    );
  }

  _invokeListeners(event: MiniEvent, capturePhase: boolean) {
    const list = [...(this._listeners.get(event.type) ?? [])];
    event.currentTarget = this;
    for (const rec of list) {
      if (rec.capture !== capturePhase) continue;
      rec.fn(event);
      if (event._immediateStopped) break;
    }
  }
}

class MiniNode extends MiniTarget {
  nodeType: number;
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  ownerDocument: MiniDocument;
  nodeValue: string | null = null;

  constructor(nodeType: number, ownerDocument: MiniDocument) {
    super();
    this.nodeType = nodeType;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): MiniNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get isConnected(): boolean {
    let cur: MiniNode | null = this;
    while (cur) {
      if (cur === this.ownerDocument || cur === this.ownerDocument.body) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  appendChild(child: MiniNode): MiniNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(child: MiniNode, ref: MiniNode | null): MiniNode {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild(child: MiniNode): MiniNode {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  contains(other: MiniNode | null): boolean {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  get textContent(): string {
    if (this.nodeType === 3) return this.nodeValue ?? '';
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(v: string) {
    if (this.nodeType === 3) {
      this.nodeValue = String(v);
      return;
    }
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (v) {
      this.appendChild(this.ownerDocument.createTextNode(String(v)));
    }
  }

  dispatchEvent(event: MiniEvent): boolean {
    event.target = this;
    const chain: MiniTarget[] = [];
    let cur: MiniNode | null = this;
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentNode;
    }
    chain.unshift(this.ownerDocument);
    chain.unshift(this.ownerDocument.defaultView);

    // Capture phase (top -> target)
    for (let i = 0; i < chain.length - 1; i++) {
      chain[i]!._invokeListeners(event, true);
      if (event._stopped) return !event.defaultPrevented;
    }
    // Target phase
    this._invokeListeners(event, true);
    if (!event._stopped) this._invokeListeners(event, false);
    if (event._stopped || !event.bubbles) return !event.defaultPrevented;

    // Bubble phase (parent -> top)
    for (let i = chain.length - 2; i >= 0; i--) {
      chain[i]!._invokeListeners(event, false);
      if (event._stopped) break;
    }
    return !event.defaultPrevented;
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  nodeName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes = new Map<string, string>();
  style: Record<string, any> = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
    removeProperty(k: string) {
      delete this[k];
    },
  };
  disabled = false;
  tabIndex = 0;
  type = '';
  _value = '';

  constructor(tag: string, doc: MiniDocument) {
    super(1, doc);
    this.tagName = tag.toUpperCase();
    this.nodeName = this.tagName;
  }

  get value(): string {
    return this._value;
  }
  set value(v: string) {
    this._value = String(v);
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }
  set className(v: string) {
    this.attributes.set('class', v);
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
    if (name === 'tabindex') this.tabIndex = Number(value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  click() {
    if (this.disabled) return;
    this.dispatchEvent(new MiniEvent('click', { bubbles: true, cancelable: true }));
  }

  querySelectorAll(selector: string): MiniElement[] {
    const out: MiniElement[] = [];
    const parts = selector.split(',').map((s) => s.trim());
    const matches = (el: MiniElement): boolean =>
      parts.some((sel) => {
        const testIdMatch = sel.match(/^\[data-testid="([^"]+)"\]$/);
        if (testIdMatch) return el.getAttribute('data-testid') === testIdMatch[1];
        if (sel.includes(':not([disabled])')) {
          const tag = sel.split(':')[0]!.toUpperCase();
          if (tag && el.tagName !== tag) return false;
          return !el.disabled;
        }
        return el.tagName === sel.toUpperCase();
      });

    const walk = (node: MiniNode) => {
      for (const child of node.childNodes) {
        if (child instanceof MiniElement) {
          if (matches(child)) out.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector: string): MiniElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class MiniWindow extends MiniTarget {
  document!: MiniDocument;
  HTMLElement = MiniElement;
  SVGElement = MiniElement;
  HTMLIFrameElement = class MiniIFrame extends MiniElement {};
  Element = MiniElement;
  Node = MiniNode;
  Event = MiniEvent;
  KeyboardEvent = MiniEvent;
  MouseEvent = MiniEvent;

  dispatchEvent(event: MiniEvent): boolean {
    event.target = this;
    this._invokeListeners(event, true);
    if (!event._stopped) {
      this._invokeListeners(event, false);
    }
    return !event.defaultPrevented;
  }
}

class MiniDocument extends MiniNode {
  defaultView: MiniWindow;
  documentElement: MiniElement;
  body: MiniElement;
  activeElement: MiniElement | null = null;

  constructor(win: MiniWindow) {
    super(9, null as any);
    this.ownerDocument = this;
    this.defaultView = win;
    this.documentElement = new MiniElement('html', this);
    this.body = new MiniElement('body', this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createElementNS(_ns: string, tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createTextNode(text: string): MiniNode {
    const n = new MiniNode(3, this);
    n.nodeValue = String(text);
    return n;
  }

  querySelector(selector: string): MiniElement | null {
    return this.body.querySelector(selector);
  }
}

describe('ConfirmPanel component', () => {
  let win: MiniWindow;
  let doc: MiniDocument;
  let container: MiniElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    win = new MiniWindow();
    doc = new MiniDocument(win);
    win.document = doc;

    (globalThis as any).window = win;
    (globalThis as any).document = doc;
    (globalThis as any).HTMLElement = MiniElement;
    (globalThis as any).SVGElement = MiniElement;
    (globalThis as any).HTMLIFrameElement = win.HTMLIFrameElement;
    (globalThis as any).Element = MiniElement;
    (globalThis as any).Node = MiniNode;
    (globalThis as any).KeyboardEvent = MiniEvent;

    container = doc.createElement('div');
    doc.body.appendChild(container);
    root = createRoot(container as unknown as Element);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    delete (globalThis as any).window;
    delete (globalThis as any).document;
    delete (globalThis as any).HTMLElement;
    delete (globalThis as any).SVGElement;
    delete (globalThis as any).HTMLIFrameElement;
    delete (globalThis as any).Element;
    delete (globalThis as any).Node;
    delete (globalThis as any).KeyboardEvent;
    delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
  });

  it('focuses the Cancel button on open and restores focus to trigger on close', async () => {
    const trigger = doc.createElement('button');
    doc.body.appendChild(trigger);
    trigger.focus();
    expect(doc.activeElement).toBe(trigger);

    const onCancel = vi.fn();
    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: true,
          title: 'Delete Save Slot 2?',
          body: 'Calloway, MD 8 will be removed.',
          confirmLabel: 'Delete save',
          tone: 'danger',
          onConfirm: () => {},
          onCancel,
        }),
      );
    });

    const cancelBtn = doc.querySelector('[data-testid="confirm-panel-cancel"]');
    expect(cancelBtn).not.toBeNull();
    expect(doc.activeElement).toBe(cancelBtn);

    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: false,
          title: 'Delete Save Slot 2?',
          body: 'Calloway, MD 8 will be removed.',
          confirmLabel: 'Delete save',
          tone: 'danger',
          onConfirm: () => {},
          onCancel,
        }),
      );
    });

    expect(doc.activeElement).toBe(trigger);
  });

  it('Esc cancels ConfirmPanel only and does not close parent Modal.tsx', async () => {
    const parentClose = vi.fn();
    const panelCancel = vi.fn();

    await act(async () => {
      root.render(
        <Modal isOpen={true} onClose={parentClose} title="Settings">
          <ConfirmPanel
            open={true}
            title="Delete all local saves?"
            body="Everything stored locally will be wiped."
            confirmLabel="Delete all saves"
            tone="danger"
            onConfirm={() => {}}
            onCancel={panelCancel}
          />
        </Modal>,
      );
    });

    await act(async () => {
      win.dispatchEvent(new MiniEvent('keydown', { key: 'Escape', cancelable: true }));
    });

    expect(panelCancel).toHaveBeenCalledTimes(1);
    expect(parentClose).not.toHaveBeenCalled();
  });

  it('clicking the dim backdrop cancels, while clicking inside the panel does not', async () => {
    const onCancel = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: true,
          title: 'Overwrite Save Slot 1?',
          body: 'Old save will be replaced.',
          confirmLabel: 'Overwrite save',
          tone: 'danger',
          onConfirm: () => {},
          onCancel,
        }),
      );
    });

    const panel = doc.querySelector('[data-testid="confirm-panel"]')!;
    const backdrop = doc.querySelector('[data-testid="confirm-panel-backdrop"]')!;

    await act(async () => {
      panel.click();
    });
    expect(onCancel).not.toHaveBeenCalled();

    await act(async () => {
      backdrop.click();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('double-clicking confirm calls onConfirm only once and closes when resolved', async () => {
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        }),
    );

    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: true,
          title: 'Delete Save Slot 1?',
          body: 'Slot 1 will be deleted.',
          confirmLabel: 'Delete save',
          tone: 'danger',
          onConfirm,
          onCancel: () => {},
        }),
      );
    });

    const confirmBtn = doc.querySelector('[data-testid="confirm-panel-confirm"]')!;
    const cancelBtn = doc.querySelector('[data-testid="confirm-panel-cancel"]')!;

    await act(async () => {
      confirmBtn.click();
      confirmBtn.click();
    });

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirmBtn.disabled).toBe(true);
    expect(cancelBtn.disabled).toBe(true);

    await act(async () => {
      resolveConfirm();
      await Promise.resolve();
    });

    expect(doc.querySelector('[data-testid="confirm-panel"]')).toBeNull();
  });

  it('keeps the panel open and shows the error when onConfirm throws', async () => {
    const onConfirm = vi.fn(async () => {
      throw new Error('IndexedDB quota error');
    });

    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: true,
          title: 'Delete Save Slot 3?',
          body: 'Slot 3 will be deleted.',
          confirmLabel: 'Delete save',
          tone: 'danger',
          onConfirm,
          onCancel: () => {},
        }),
      );
    });

    const confirmBtn = doc.querySelector('[data-testid="confirm-panel-confirm"]')!;

    await act(async () => {
      confirmBtn.click();
      await Promise.resolve();
    });

    expect(doc.querySelector('[data-testid="confirm-panel"]')).not.toBeNull();
    const errEl = doc.querySelector('[data-testid="confirm-panel-error"]');
    expect(errEl?.textContent).toContain('IndexedDB quota error');
    expect(confirmBtn.disabled).toBe(false);
  });

  it('keeps "Delete all" disabled until DELETE is typed', async () => {
    const onConfirm = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: true,
          title: 'Delete all local saves?',
          body: 'Every local slot will be removed.',
          confirmLabel: 'Delete all saves',
          requireText: 'DELETE',
          tone: 'danger',
          onConfirm,
          onCancel: () => {},
        }),
      );
    });

    const confirmBtn = doc.querySelector('[data-testid="confirm-panel-confirm"]')!;
    const input = doc.querySelector('[data-testid="confirm-panel-input"]')!;

    expect(confirmBtn.disabled).toBe(true);

    // Trigger React's onChange via input event + value update
    const setInputValue = async (val: string) => {
      await act(async () => {
        input.value = val;
        // React attaches onChange to input/change listeners; invoke its React props handler cleanly
        const propsKey = Object.keys(input).find((k) => k.startsWith('__reactProps$'));
        if (propsKey) {
          (input as any)[propsKey].onChange?.({ target: input, currentTarget: input });
        }
      });
    };

    await setInputValue('DEL');
    expect(confirmBtn.disabled).toBe(true);

    await setInputValue('delete');
    expect(confirmBtn.disabled).toBe(true);

    await setInputValue('DELETE');
    expect(confirmBtn.disabled).toBe(false);

    await act(async () => {
      confirmBtn.click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('traps Tab and Shift+Tab focus inside the panel', async () => {
    await act(async () => {
      root.render(
        React.createElement(ConfirmPanel, {
          open: true,
          title: 'Load Calloway, MD 8?',
          body: 'Anything since your last save is lost.',
          confirmLabel: 'Load save',
          tone: 'neutral',
          onConfirm: () => {},
          onCancel: () => {},
        }),
      );
    });

    const cancelBtn = doc.querySelector('[data-testid="confirm-panel-cancel"]')!;
    const confirmBtn = doc.querySelector('[data-testid="confirm-panel-confirm"]')!;
    expect(doc.activeElement).toBe(cancelBtn);

    // Shift+Tab from first button wraps to last button
    await act(async () => {
      win.dispatchEvent(new MiniEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }));
    });
    expect(doc.activeElement).toBe(confirmBtn);

    // Tab from last button wraps back to first button
    await act(async () => {
      win.dispatchEvent(
        new MiniEvent('keydown', { key: 'Tab', shiftKey: false, cancelable: true }),
      );
    });
    expect(doc.activeElement).toBe(cancelBtn);
  });
});
