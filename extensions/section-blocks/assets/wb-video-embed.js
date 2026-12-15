if (!customElements.get('wb-video')) {
  customElements.define('wb-video', class extends HTMLElement {
    connectedCallback() {
      var self = this;
      this.addEventListener('click', function () { self.play(); }, { once: true });
    }
    play() {
      var src = this.dataset.src;
      if (!src) return;
      var frame = document.createElement('iframe');
      frame.src = src;
      frame.title = 'Video';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
      this.classList.add('is-playing');
      this.appendChild(frame);
    }
  });
}
