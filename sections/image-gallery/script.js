if (!customElements.get('wb-gallery')) {
  customElements.define('wb-gallery', class extends HTMLElement {
    connectedCallback() {
      if (!this.hasAttribute('data-lightbox')) return;
      this.addEventListener('click', (e) => {
        const a = e.target.closest('[data-wb-zoom]'); if (!a) return;
        e.preventDefault(); this.open([...this.querySelectorAll('[data-wb-zoom]')].indexOf(a));
      });
    }
    open(i) {
      const items = [...this.querySelectorAll('[data-wb-zoom]')];
      const lb = document.createElement('div'); lb.className = 'wb-lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
      lb.innerHTML = '<img alt=""><p class="wb-lb__cap"></p><button class="wb-lb__x" aria-label="Close">&times;</button>' +
        (items.length > 1 ? '<button class="wb-lb__p" aria-label="Previous">&#8249;</button><button class="wb-lb__n" aria-label="Next">&#8250;</button>' : '');
      const img = lb.querySelector('img'), cap = lb.querySelector('.wb-lb__cap'), back = document.activeElement;
      const show = (n) => { i = (n + items.length) % items.length; img.src = items[i].href; img.alt = items[i].dataset.caption || ''; cap.textContent = items[i].dataset.caption || ''; };
      const close = () => { lb.classList.remove('is-open'); document.removeEventListener('keydown', key); document.documentElement.style.overflow = ''; setTimeout(() => lb.remove(), 250); back && back.focus(); };
      const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft') show(i - 1); };
      lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
      lb.querySelector('.wb-lb__x').onclick = close;
      const p = lb.querySelector('.wb-lb__p'), n = lb.querySelector('.wb-lb__n');
      if (p) { p.onclick = () => show(i - 1); n.onclick = () => show(i + 1); }
      let x0 = null; lb.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
      lb.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1)); x0 = null; });
      document.addEventListener('keydown', key); document.documentElement.style.overflow = 'hidden';
      show(i); document.body.appendChild(lb); requestAnimationFrame(() => lb.classList.add('is-open')); lb.querySelector('.wb-lb__x').focus();
    }
  });
}
