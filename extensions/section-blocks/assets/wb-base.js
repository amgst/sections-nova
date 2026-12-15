/* wb base: the <wb-section> element that runs entrance animations. Safe to load
   many times; it only defines itself once. */
if (!customElements.get('wb-section')) {
  customElements.define('wb-section', class extends HTMLElement {
    connectedCallback() {
      var anim = this.dataset.anim;
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var editor = window.Shopify && window.Shopify.designMode;
      if (!anim || anim === 'none' || reduce || editor || !('IntersectionObserver' in window)) {
        this.classList.add('wb-in');
        return;
      }
      this.classList.add('wb-js');
      var self = this;
      this._io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { self.classList.add('wb-in'); self._io.disconnect(); }
        });
      }, { rootMargin: '0px 0px -8% 0px' });
      this._io.observe(this);
    }
    disconnectedCallback() { if (this._io) this._io.disconnect(); }
  });
}
/* <wb-carousel>: scroll-snap slider with arrows, dots and optional autoplay,
   shared by every section that slides. */
if (!customElements.get('wb-carousel')) {
  customElements.define('wb-carousel', class extends HTMLElement {
    connectedCallback() {
      var self = this;
      this.track = this.querySelector('.wb-carousel__track');
      if (!this.track) return;
      this.slides = Array.prototype.slice.call(this.track.children);
      var prev = this.querySelector('.wb-carousel__prev');
      var next = this.querySelector('.wb-carousel__next');
      if (prev) prev.addEventListener('click', function () { self.go(self.index() - 1); });
      if (next) next.addEventListener('click', function () { self.go(self.index() + 1); });
      var dots = this.querySelector('.wb-carousel__dots');
      if (dots && this.slides.length > 1) {
        dots.innerHTML = '';
        this.slides.forEach(function (_s, i) {
          var b = document.createElement('button');
          b.type = 'button';
          b.setAttribute('aria-label', 'Go to slide ' + (i + 1));
          b.addEventListener('click', function () { self.go(i); });
          dots.appendChild(b);
        });
        this.dots = Array.prototype.slice.call(dots.children);
      }
      this.track.addEventListener('scroll', function () {
        window.cancelAnimationFrame(self._raf);
        self._raf = window.requestAnimationFrame(function () { self.mark(); });
      }, { passive: true });
      this.mark();
      this.classList.add('is-ready');
      var secs = parseFloat(this.dataset.autoplay || '0');
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (secs > 0 && !reduce && !(window.Shopify && window.Shopify.designMode) && this.slides.length > 1) {
        var stop = function () { window.clearInterval(self._timer); };
        var start = function () { stop(); self._timer = window.setInterval(function () { self.go(self.index() + 1, true); }, secs * 1000); };
        this.addEventListener('mouseenter', stop);
        this.addEventListener('mouseleave', start);
        this.addEventListener('focusin', stop);
        start();
      }
      this.addEventListener('shopify:block:select', function (e) {
        var i = self.slides.indexOf(e.target.closest('.wb-carousel__slide'));
        if (i > -1) self.go(i);
      });
    }
    disconnectedCallback() { window.clearInterval(this._timer); }
    step() { return this.slides.length > 1 ? this.slides[1].offsetLeft - this.slides[0].offsetLeft : this.track.clientWidth; }
    index() { return Math.round(this.track.scrollLeft / Math.max(1, this.step())); }
    go(i, wrap) {
      var max = this.slides.length - 1;
      var perView = Math.max(1, Math.round(this.track.clientWidth / Math.max(1, this.step())));
      var last = Math.max(0, max - perView + 1);
      if (i > last) i = wrap || this.dataset.loop === 'true' ? 0 : last;
      if (i < 0) i = this.dataset.loop === 'true' ? last : 0;
      this.track.scrollTo({ left: this.slides[i].offsetLeft - this.slides[0].offsetLeft, behavior: 'smooth' });
    }
    mark() {
      var i = this.index();
      if (this.dots) this.dots.forEach(function (d, n) { d.setAttribute('aria-current', n === i ? 'true' : 'false'); });
      this.slides.forEach(function (s, n) { s.classList.toggle('is-active', n === i); });
    }
  });
}
