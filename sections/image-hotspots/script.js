if (!customElements.get('wb-hotspots')) {
  customElements.define('wb-hotspots', class extends HTMLElement {
    connectedCallback() {
      this.addEventListener('click', (e) => {
        const dot = e.target.closest('.wb-hs__dot');
        if (!dot) return;
        const spot = dot.parentElement, open = !spot.classList.contains('is-open');
        this.closeAll(); if (open) this.toggle(spot, true);
      });
      document.addEventListener('click', (e) => { if (!this.contains(e.target)) this.closeAll(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeAll(); });
      this.addEventListener('shopify:block:select', (e) => { this.closeAll(); this.toggle(e.target, true); });
    }
    toggle(spot, on) {
      spot.classList.toggle('is-open', on);
      const b = spot.querySelector('.wb-hs__dot'), c = spot.querySelector('.wb-hs__card');
      if (b) b.setAttribute('aria-expanded', on); if (c) c.hidden = !on;
    }
    closeAll() { this.querySelectorAll('.wb-hs__spot.is-open').forEach((s) => this.toggle(s, false)); }
  });
}
