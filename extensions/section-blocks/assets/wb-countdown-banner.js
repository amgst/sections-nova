if (!customElements.get('wb-countdown')) {
  customElements.define('wb-countdown', class extends HTMLElement {
    connectedCallback() {
      var off = (this.dataset.offset || '+0000').replace(/^([+-])(\d\d)(\d\d)$/, '$1$2:$3');
      this.end = Date.parse(this.dataset.end + off);
      this.parts = {};
      var self = this;
      this.querySelectorAll('[data-unit]').forEach(function (el) { self.parts[el.dataset.unit] = el; });
      this.tick();
      this.timer = window.setInterval(function () { self.tick(); }, 1000);
    }
    disconnectedCallback() { window.clearInterval(this.timer); }
    tick() {
      if (isNaN(this.end)) return;
      var left = Math.max(0, this.end - Date.now());
      var pad = function (n) { return n < 10 ? '0' + n : String(n); };
      var d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1e3) % 60;
      if (this.parts.d) this.parts.d.textContent = pad(d);
      if (this.parts.h) this.parts.h.textContent = pad(h);
      if (this.parts.m) this.parts.m.textContent = pad(m);
      if (this.parts.s) this.parts.s.textContent = pad(s);
      if (left === 0) {
        window.clearInterval(this.timer);
        this.classList.add('is-done');
        var done = this.querySelector('.wb-cd__done');
        if (done && done.textContent.trim()) done.hidden = false;
        if (this.dataset.hide === 'true' && !(window.Shopify && window.Shopify.designMode)) {
          var section = this.closest('wb-section');
          if (section) section.style.display = 'none';
        }
      }
    }
  });
}
