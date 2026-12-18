/* Brightness changed inside CS2 -> offer once to save it to the config.

   Asked only when this window gets focus back, or once the game has closed
   (CS2 may only write the new value then). Never polls during a match, never
   takes focus, never asks twice for the same change: a "no" is remembered by
   the app, and a card already shown is not shown again in this run. */
(() => {
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const shown = new Set();
  let card = null, asking = false, gameWas = null, retry = null;

  const pct = (p, raw) => (p === null || p === undefined) ? String(raw) : p + "%";

  function close() {
    if (!card) return;
    const el = card; card = null;
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 160);
  }

  function render(offer) {
    close();
    const el = document.createElement("section");
    el.className = "bright-offer";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.dataset.key = offer.key;
    el.innerHTML =
      '<div class="ic" data-tooltip="Brightness saved inside CS2">' + (window.PrismIcons ? PrismIcons.icon('sun','Brightness saved inside CS2') : SUN) + "</div>" +
      "<b>Brightness changed in CS2</b>" +
      '<div class="mv"><span class="was">' + esc(pct(offer.from_pct, offer.from)) + "</span>" +
      '<span class="arrow" aria-label="changed to">' + (window.PrismIcons ? PrismIcons.icon('right','Brightness changed to this value') : '→') + '</span><span class="now">' + esc(pct(offer.to_pct, offer.to)) + "</span></div>" +
      '<div class="acts"><button type="button" class="save" data-tooltip="Save this brightness to your config">' + (window.PrismIcons ? PrismIcons.icon('check','Save this brightness to your config') : TICK) + "Save</button>" +
      '<button type="button" class="keep" data-tooltip="Keep your previous saved brightness">' + (window.PrismIcons ? PrismIcons.icon('close','Keep your previous saved brightness') : CROSS) + "Keep old</button></div>" +
      '<div class="note">' + (offer.adds_line ? "Adds it to " : "Saves to ") + esc(offer.file || "your config") + "</div>";
    const answer = async (save) => {
      el.querySelectorAll("button").forEach(b => { b.disabled = true; });
      try {
        const r = await api("/api/brightness/answer", { save, key: offer.key });
        close();
        if (save && r.saved) status("Brightness " + pct(r.percent, r.value) + " saved", { kind: "done", title: "Saved" });
      } catch (err) {
        close();
        status(err, true);
      }
    };
    el.querySelector(".save").addEventListener("click", () => answer(true));
    el.querySelector(".keep").addEventListener("click", () => answer(false));
    document.body.appendChild(el);
    card = el;
  }

  // reason: "focus", "exit" or "popup". CS2 is often still writing its
  // settings file right as it loses focus or closes, so a settling file is
  // read again a few times (about 10 s) before giving up.
  async function check(reason, tries = 0) {
    if (asking) return;
    asking = true;
    let found = null;
    try { found = await api("/api/brightness/check", {}); }
    catch (err) { found = null; }
    finally { asking = false; }
    if (!found) return;
    if (found.state === "offer") {
      if (shown.has(found.key) || (card && card.dataset.key === found.key)) return;
      shown.add(found.key);
      render(found);
    } else if (found.state === "settling") {
      if (tries < 7) {
        clearTimeout(retry);
        retry = setTimeout(() => check(reason, tries + 1), 1500);
      }
    } else if (card) {
      close();                     // answered in the other window, or undone in the game
    }
  }

  window.addEventListener("focus", () => check("focus"));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check("focus"); });

  window.cs2Brightness = {
    check,
    // Told the game's running flag on every status read; acts on running -> closed.
    game(up) {
      if (typeof up !== "boolean") return;
      if (gameWas === true && up === false) check("exit");
      gameWas = up;
    },
  };
})();
