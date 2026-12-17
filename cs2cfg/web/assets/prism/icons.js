/* Original 24-unit line art, always painted with the active theme's currentColor. */
(() => {
  'use strict';
  const art={
    display:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
    speed:'<path d="m13 3-8 11h6l-1 7 9-12h-7z"/>',
    edit:'<path d="m15 4 5 5M4 20l5-1 12-12-5-5L4 14z"/>',
    cloud:'<path d="M7 18a5 5 0 0 1-1-9 6 6 0 0 1 11-1 5 5 0 0 1 1 10z"/>',
    laptop:'<path d="M5 17V5h14v12M2 17h20l-2 3H4z"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    wait:'<path d="M6 3h12M6 21h12M7 3v4l10 10v4M17 3v4L7 17v4"/>',
    warning:'<path d="m12 3 10 18H2zM12 9v5M12 17v.1"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    settings:'<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/>',
    file:'<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6"/>',
    upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
    download:'<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    external:'<path d="M14 4h6v6M20 4 10 14M10 4H4v16h16v-6"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    refresh:'<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>',
    up:'<path d="m6 15 6-6 6 6"/>', down:'<path d="m6 9 6 6 6-6"/>',
    right:'<path d="m9 6 6 6-6 6"/>', left:'<path d="m15 6-6 6 6 6"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    add:'<path d="M12 4v16M4 12h16"/>', remove:'<path d="M4 12h16"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5M12 17v.1"/>'
  };
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function icon(name,label) {
    return '<span class="prism-icon" data-tooltip="'+escape(label)+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+(art[name]||art.file)+'</svg></span>';
  }
  window.PrismIcons=Object.freeze({icon});
})();
