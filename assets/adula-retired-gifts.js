(() => {
  if (window.AdulaRetiredGiftsReview) return;
  const root = window.Shopify?.routes?.root || '/';
  const config = document.getElementById('adula-retired-gifts-messages');
  if (!config) return;
  const messages = JSON.parse(config.textContent);
  const nativeFetch = window.fetch.bind(window);
  const bypass = new WeakSet();
  let accepted = null;
  let checking = false;
  let dialog;
  let pendingResume = null;
  let reviewedCart = null;
  const endpoint = (path) => `${root}${path}`.replace(/\/{2,}/g, '/');
  const trays = (cart) => (cart.items || []).filter((item) => Number(item.variant_id || item.id) === 47977612837027 || item.handle === 'bandeja-de-joias-em-veludo');
  const signature = (cart) => JSON.stringify([cart.token, trays(cart).map((item) => [item.key, item.quantity, item.final_line_price])]);
  const request = async (path, options = {}) => {
    const response = await nativeFetch(endpoint(path), { credentials: 'same-origin', ...options });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  const readCart = () => request('cart.js', { cache: 'no-store', headers: { Accept: 'application/json' } });
  const money = (cents, cart) => new Intl.NumberFormat(document.documentElement.lang || 'pt-BR', { style: 'currency', currency: cart.currency || 'BRL' }).format(cents / 100);
  const notify = (cart) => document.documentElement.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true, detail: { cart, source: 'adula-retired-gifts' } }));
  const close = () => { dialog.close(); pendingResume = null; };
  const ensureDialog = () => {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'adula-tray-review';
    dialog.setAttribute('aria-labelledby', 'adula-tray-review-title');
    const style = document.createElement('style');
    style.textContent = '.adula-tray-review{position:fixed;inset:0;margin:auto;width:min(32rem,calc(100% - 2rem));max-height:calc(100% - 2rem);overflow:auto;padding:1.5rem;border:1px solid #d8b98b;border-radius:4px;background:#faf5ed;color:#532e1d;z-index:2147483647}.adula-tray-review::backdrop{background:rgb(0 0 0 / .45)}.adula-tray-review p{margin:0 0 1rem}.adula-tray-review__actions{display:grid;gap:.65rem}.adula-tray-review button{padding:.85rem 1rem;border:1px solid #532e1d;min-height:44px;cursor:pointer}.adula-tray-review [data-tray-keep]{background:#532e1d;color:#fff}.adula-tray-review button:focus-visible{outline:2px solid #861b25;outline-offset:3px}.adula-tray-review button:disabled{opacity:.5;cursor:wait}';
    document.head.appendChild(style);
    const heading = document.createElement('p');
    heading.id = 'adula-tray-review-title'; heading.className = 'h5'; heading.textContent = messages.title;
    const explanation = document.createElement('p'); explanation.textContent = messages.explanation;
    const summary = document.createElement('p'); summary.dataset.traySummary = '';
    const status = document.createElement('p'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.dataset.trayStatus = '';
    const actions = document.createElement('div'); actions.className = 'adula-tray-review__actions';
    for (const [action, label] of [['keep', messages.keep], ['remove', messages.remove], ['cancel', messages.cancel]]) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset[`tray${action[0].toUpperCase()}${action.slice(1)}`] = ''; button.textContent = label;
      actions.appendChild(button);
    }
    dialog.append(heading, explanation, summary, status, actions); document.body.appendChild(dialog);
    dialog.addEventListener('cancel', () => { pendingResume = null; });
    dialog.querySelector('[data-tray-cancel]').addEventListener('click', close);
    const act = async (remove) => {
      const buttons = dialog.querySelectorAll('button'); buttons.forEach((button) => { button.disabled = true; });
      const status = dialog.querySelector('[data-tray-status]'); status.textContent = '';
      try {
        const current = await readCart();
        if (signature(current) !== signature(reviewedCart)) { reviewedCart = current; renderSummary(current); return; }
        let cart = current;
        if (remove) {
          const updates = Object.fromEntries(trays(current).map((item) => [item.key, 0]));
          if (Object.keys(updates).length) cart = await request('cart/update.js', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ updates }) });
          if (trays(cart).length) throw new Error('tray-remains');
          accepted = null;
        } else {
          accepted = signature(current);
        }
        const resume = pendingResume; close();
        if (remove) { notify(cart); window.location.assign(endpoint('cart')); }
        else if (resume) resume();
      } catch (_) { status.textContent = messages.error; }
      finally { buttons.forEach((button) => { button.disabled = false; }); }
    };
    dialog.querySelector('[data-tray-keep]').addEventListener('click', () => act(false));
    dialog.querySelector('[data-tray-remove]').addEventListener('click', () => act(true));
  };
  const renderSummary = (cart) => {
    dialog.querySelector('[data-tray-summary]').textContent = trays(cart).map((item) => `${item.product_title || item.title} · ${item.quantity} × ${money(item.final_price, cart)} · ${money(item.final_line_price, cart)}`).join('\n');
  };
  const review = (cart, resume) => {
    ensureDialog(); reviewedCart = cart; pendingResume = resume; renderSummary(cart);
    dialog.querySelectorAll('button').forEach((button) => { button.disabled = false; });
    dialog.querySelector('[data-tray-status]').textContent = '';
    if (!dialog.open) dialog.showModal();
  };
  const gate = async (resume) => {
    if (checking) return;
    checking = true;
    try {
      const cart = await readCart();
      if (!trays(cart).length || accepted === signature(cart)) resume();
      else review(cart, resume);
    } catch (_) {
      ensureDialog(); dialog.querySelector('[data-tray-status]').textContent = messages.error;
      dialog.querySelector('[data-tray-keep]').disabled = true;
      dialog.querySelector('[data-tray-remove]').disabled = true;
      if (!dialog.open) dialog.showModal();
    } finally { checking = false; }
  };
  document.addEventListener('click', (event) => {
    const control = event.target instanceof Element ? event.target.closest('a[href*="/checkout"], button[name="checkout"], input[name="checkout"], [data-checkout]') : null;
    if (!control) return;
    if (bypass.has(control)) { bypass.delete(control); return; }
    event.preventDefault(); event.stopImmediatePropagation();
    gate(() => { bypass.add(control); if (control.form) bypass.add(control.form); control.click(); });
  }, true);
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (bypass.has(form)) { bypass.delete(form); return; }
    if (event.submitter?.name !== 'checkout' && !/\/checkout(?:\?|$)/.test(form.action)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const submitter = event.submitter;
    gate(() => { bypass.add(form); form.requestSubmit(submitter || undefined); });
  }, true);
  window.AdulaRetiredGiftsReview = { version: '2026-12-14', automaticGiftsEnabled: false };
})();

