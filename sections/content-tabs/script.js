if (!customElements.get('wb-tabs')) {
  customElements.define('wb-tabs', class extends HTMLElement {
    connectedCallback() {
      this.tabs = [...this.querySelectorAll('[role=tab]')];
      this.tabs.forEach((t, i) => {
        t.addEventListener('click', () => this.select(i));
        t.addEventListener('keydown', (e) => {
          const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (d) { e.preventDefault(); const n = (i + d + this.tabs.length) % this.tabs.length; this.select(n); this.tabs[n].focus(); }
        });
      });
      this.addEventListener('shopify:block:select', (e) => { const i = this.tabs.indexOf(e.target); if (i > -1) this.select(i); });
    }
    select(i) {
      this.tabs.forEach((t, n) => {
        const on = n === i; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
        const p = this.querySelector('#' + t.getAttribute('aria-controls')); if (p) p.hidden = !on;
      });
    }
  });
}
