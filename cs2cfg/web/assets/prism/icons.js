/* Original 24-unit line art, always painted with the active theme's currentColor. */
(() => {
  'use strict';
  const art={
    number:'<path d="M9 3 7 21M17 3l-2 18M4 9h16M3 15h16"/>',
    search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
    target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    keyboard:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M7 16h10"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
    pause:'<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
    play:'<path d="m8 4 12 8-12 8z"/>',
    team:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-4a6 6 0 0 1 12 0v4M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v2"/>',
    grenade:'<path d="m14 4 4 3-2 3M13 5l-2 3M18 7l3-2M6 11l8-2 5 9-9 4-6-7zM6 11l11 7"/>',
    bot:'<rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M2 12h2M20 12h2M8 16h8"/><circle cx="8" cy="11" r="1"/><circle cx="16" cy="11" r="1"/>',
    infinity:'<path d="M12 12c-3-6-9-6-9 0s6 6 9 0 9-6 9 0-6 6-9 0z"/>',
    path:'<path d="M3 20c2-19 13-19 17-5M16 14l4 3 2-5"/>',
    cart:'<path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"/>',
    coins:'<ellipse cx="9" cy="6" rx="6" ry="3"/><path d="M3 6v5c0 4 12 4 12 0V6M3 11v5c0 3 8 4 11 1M18 9c4 1 4 4 0 5M21 12v6c0 3-7 4-7 1v-5"/>',
    skull:'<path d="M7 16a8 8 0 1 1 10 0v5H7zM10 18v3M14 18v3"/><circle cx="8.5" cy="10" r="1.5"/><circle cx="15.5" cy="10" r="1.5"/><path d="m11 15 1-2 1 2"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1"/>',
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
