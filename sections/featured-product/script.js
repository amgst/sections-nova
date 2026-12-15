document.addEventListener('change', function (e) {
  var sel = e.target.closest && e.target.closest('.wb-fp__select');
  if (!sel) return;
  var opt = sel.options[sel.selectedIndex];
  var root = sel.closest('.wb-fp');
  var price = root.querySelector('[data-wb-fp-price]');
  if (price) {
    price.innerHTML = '';
    var cur = document.createElement('span'); cur.textContent = opt.dataset.price || ''; price.appendChild(cur);
    if (opt.dataset.compare) { var c = document.createElement('s'); c.textContent = opt.dataset.compare; price.appendChild(c); }
  }
  var img = root.querySelector('[data-wb-fp-img]');
  if (img && opt.dataset.img) { img.removeAttribute('srcset'); img.src = opt.dataset.img; }
});
