(function () {
  function run(el) {
    var end = parseFloat(el.dataset.wbCount); if (isNaN(end)) return;
    var dec = (String(el.dataset.wbCount).split('.')[1] || '').length, t0 = null, dur = 1600;
    function step(t) { t0 = t0 || t; var p = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      el.textContent = (end * e).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (p < 1) requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }
  function init() {
    var els = document.querySelectorAll('[data-wb-count]:not([data-wb-counted])');
    if (!els.length) return;
    if (!('IntersectionObserver' in window) || (window.Shopify && Shopify.designMode) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); run(en.target); } }); }, { threshold: .4 });
    els.forEach(function (el) { el.setAttribute('data-wb-counted', ''); io.observe(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  document.addEventListener('shopify:section:load', init);
})();
