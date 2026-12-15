if (!customElements.get('wb-compare')) {
  customElements.define('wb-compare', class extends HTMLElement {
    connectedCallback() {
      const r = this.querySelector('.wb-ba__range'); if (!r) return;
      const set = () => this.style.setProperty('--pos', r.value + '%');
      r.addEventListener('input', set); set();
    }
  });
}
