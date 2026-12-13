/**
 * Bộ icon SVG hình học tự thiết kế (tránh lỗi font emoji trên Windows/Chrome).
 */
(function () {
  const ICON_PATHS = {
    truck:
      '<rect x="2" y="7" width="13" height="9" rx="2"/><path d="M15 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    ship:
      '<path d="M3 15l2 4h14l2-4z"/><path d="M6 15V8h8l3 7"/><path d="M9 8V5h3v3"/>',
    torch:
      '<path d="M12 3c2 2.4 3 4.2 3 5.8a3 3 0 1 1-6 0c0-1.6 1-3.4 3-5.8z"/><path d="M9 12h6l-1.2 9h-3.6z"/>',
    star:
      '<polygon points="12,2 15,8.5 22,9.3 17,14.2 18.2,21 12,17.6 5.8,21 7,14.2 2,9.3 9,8.5"/>',
    compass:
      '<circle cx="12" cy="12" r="9"/><polygon points="14.8,9.2 13.2,13.2 9.2,14.8 10.8,10.8"/>',
    radio:
      '<rect x="5" y="9" width="14" height="11" rx="2"/><path d="M8 9L15 4"/><circle cx="10" cy="14.5" r="2"/><path d="M14.5 13h2.5M14.5 16h2.5"/>',
    wheat:
      '<path d="M12 21V6"/><path d="M12 8c-3-1-4-3-4-5 3 1 4 3 4 5z"/><path d="M12 12c3-1 4-3 4-5-3 1-4 3-4 5z"/><path d="M12 15c-3-1-4-3-4-5 3 1 4 3 4 5z"/>',
    flag:
      '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
    bolt:
      '<polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/>',
    scope:
      '<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="2"/>',
    supply:
      '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
    fog:
      '<path d="M6 14h11a3.5 3.5 0 0 0 .5-6.9A4.5 4.5 0 0 0 8.8 6 4 4 0 0 0 6 14z"/><path d="M4 17.5h15M7 20.5h10"/>',
    scramble:
      '<path d="M4 16c2-5 4 5 6 0s4-5 6 0 3 2 4-1"/><path d="M4 9c2-4 4 4 6 0s4-4 6 0 3 2 4-1"/>',
    lockdown:
      '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    shield:
      '<path d="M12 3l7 3v5c0 4.8-3 8.3-7 10-4-1.7-7-5.2-7-10V6z"/>',
    fire:
      '<path d="M12 2.5c2.6 2.8 4 5.2 4 7.7a4 4 0 1 1-8 0c0-2.5 1.4-4.9 4-7.7z"/>',
    trophy:
      '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v5M8 20h8"/>',
    edit:
      '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M12.5 7.5l4 4"/>',
    users:
      '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5"/><circle cx="16.5" cy="9" r="2.3"/><path d="M15.5 14.5c2.6.4 4.5 2 4.5 4.5"/>',
    soundOn:
      '<polygon points="4,9 9,9 14,5 14,19 9,15 4,15"/><path d="M17.5 8.5a5 5 0 0 1 0 7"/><path d="M20 6a8.5 8.5 0 0 1 0 12"/>',
    soundOff:
      '<polygon points="4,9 9,9 14,5 14,19 9,15 4,15"/><path d="M17 9l4 6M21 9l-4 6"/>',
    clock:
      '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    book:
      '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>'
  };

  function renderIcon(key, { size = 18, color = "currentColor", className = "" } = {}) {
    const inner = ICON_PATHS[key] || ICON_PATHS.star;
    return `<svg class="svg-ico ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  window.svgIcon = renderIcon;
})();
