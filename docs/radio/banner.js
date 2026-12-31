// Alpha owns the audio controls. The homepage manages only the player window and its lifetime.
class RonuRadio extends HTMLElement {
  connectedCallback() {
    this.listeners = new AbortController();
    const options = {signal: this.listeners.signal};
    const listen = this.querySelector('.radio-listen');
    const panel = this.querySelector('.radio-float');
    const slot = this.querySelector('.radio-frame');
    const driver = this.querySelector('.radio-drive');
    // Older browsers retain the ordinary link to the official player.
    if (typeof panel.showPopover !== 'function') return;

    function sync() {
      const loaded = !!slot.firstChild;
      listen.querySelector('span').textContent = loaded ? 'Player' : 'Listen';
      listen.setAttribute('aria-label', loaded ? 'Show Alpha FM player' : 'Listen to Alpha FM');
      listen.setAttribute('aria-expanded', String(panel.matches(':popover-open')));
      listen.classList.toggle('has-player', loaded);
    }
    function stop() {
      if (panel.matches(':popover-open')) panel.hidePopover();
      slot.replaceChildren();
      sync();
    }
    listen.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (!slot.firstChild) {
        const frame = document.createElement('iframe');
        frame.title = 'Alpha FM São Paulo official player';
        frame.referrerPolicy = 'no-referrer';
        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
        frame.allow = "autoplay 'src'; camera 'none'; microphone 'none'; geolocation 'none'";
        frame.src = listen.href;
        slot.append(frame);
      }
      panel.showPopover({source: listen});
      sync();
    }, options);
    panel.addEventListener('toggle', sync, options);
    this.querySelector('[data-stop]').addEventListener('click', () => {
      stop();
      listen.focus({preventScroll:true});
    }, options);
    driver.addEventListener('click', stop, options);
    driver.addEventListener('auxclick', event => { if (event.button === 1) stop(); }, options);
    window.addEventListener('pagehide', stop, options);
    window.addEventListener('ronu:navigate', () => {
      if (this.closest('[hidden]')) stop();
    }, options);
    sync();
  }
  disconnectedCallback() {
    this.listeners.abort();
    this.querySelector('.radio-frame').replaceChildren();
  }
}
customElements.define('ronu-radio', RonuRadio);
