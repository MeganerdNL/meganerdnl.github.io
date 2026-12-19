// Meganerd.nl – runs on every page: menu (index.html), footer year,
// site search and the image lightbox in articles.
// Loaded with "defer", so the page is fully parsed when this runs.

const SITE_NAME = "Meganerd.nl";
const ROOT = new URL("../", document.currentScript.src); // site root

/* ---------- Footer year ---------- */

const year = document.getElementById("year");
if (year) year.textContent = new Date().getFullYear();

/* ---------- Menu: on index.html each menu item shows one section ---------- */

{
  const sections = [...document.querySelectorAll("main > section")];
  const links = [...document.querySelectorAll("nav a")];

  const show = () => {
    const id = location.hash.slice(1);
    const current = sections.some(s => s.id === id) ? id : "home";
    for (const s of sections) s.hidden = s.id !== current;
    for (const a of links) {
      if (a.hash === `#${current}`) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    document.title = `${current[0].toUpperCase()}${current.slice(1)} – ${SITE_NAME}`;
    window.scrollTo(0, 0);
  };

  if (sections.length) {
    addEventListener("hashchange", show);
    show();
  }
}

/* ---------- Search ---------- */

{
  const input = document.getElementById("q");
  const box = document.getElementById("results");

  const clean = el => el.textContent.replace(/\s+/g, " ").trim();

  async function fetchDoc(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return new DOMParser().parseFromString(await res.text(), "text/html");
  }

  // Builds the search index once. The article list is read from the
  // Articles section of index.html, so a new article only needs a line there.
  let indexPromise = null;
  function loadIndex() {
    indexPromise ??= (async () => {
      const homeUrl = new URL("index.html", ROOT);
      let home;
      try {
        home = await fetchDoc(homeUrl);
      } catch (err) {
        console.warn(`Search: could not read ${homeUrl.href} (${err.message})`);
        return null;
      }

      const entries = [...home.querySelectorAll('main > section:not([data-search="off"])')].map(s => ({
        title: s.querySelector("h1").textContent.trim(),
        text: clean(s),
        url: `${homeUrl.href}#${s.id}`,
        kind: "Page"
      }));

      const articleUrls = [...home.querySelectorAll("#articles .list a[href]")]
        .map(a => new URL(a.getAttribute("href"), homeUrl));

      const articles = await Promise.all(articleUrls.map(async url => {
        try {
          const main = (await fetchDoc(url)).querySelector("main");
          main.querySelectorAll(".back").forEach(el => el.remove());
          return [{ title: main.querySelector("h1").textContent.trim(), text: clean(main), url: url.href, kind: "Article" }];
        } catch (err) {
          // One missing or misnamed file doesn't break the whole search.
          console.warn(`Search: could not read ${url.href} (${err.message})`);
          return [];
        }
      }));

      return [...entries, ...articles.flat()];
    })();
    return indexPromise;
  }

  function snippet(text, term) {
    const i = text.toLowerCase().indexOf(term);
    if (i < 0) return text.slice(0, 90);
    const start = Math.max(0, i - 30);
    return (start > 0 ? "…" : "") + text.slice(start, start + 90) + (start + 90 < text.length ? "…" : "");
  }

  function message(text) {
    const li = document.createElement("li");
    li.className = "none";
    li.textContent = text;
    box.append(li);
  }

  async function search() {
    const index = await loadIndex();
    const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    box.replaceChildren();
    if (!terms.length) { box.hidden = true; return; }
    if (!index) {
      message("Search could not load the site pages. It needs the site to be online (or served by a web server).");
      box.hidden = false;
      return;
    }
    const titleHits = e => terms.filter(t => e.title.toLowerCase().includes(t)).length;
    const hits = index
      .filter(e => terms.every(t => `${e.title} ${e.text}`.toLowerCase().includes(t)))
      .sort((a, b) => titleHits(b) - titleHits(a))
      .slice(0, 8);

    if (!hits.length) message(`No results for “${input.value.trim()}”.`);
    for (const e of hits) {
      const a = document.createElement("a");
      a.href = e.url;
      const strong = document.createElement("strong");
      strong.textContent = e.title;
      const span = document.createElement("span");
      span.textContent = `${e.kind} – ${snippet(e.text, terms[0])}`;
      a.append(strong, span);
      const li = document.createElement("li");
      li.append(a);
      box.append(li);
    }
    box.hidden = false;
  }

  const closeResults = () => { box.hidden = true; };

  if (input && box) {
    input.addEventListener("input", search);
    input.addEventListener("focus", search);
    input.addEventListener("keydown", e => {
      const first = box.querySelector("a");
      if (e.key === "Escape") closeResults();
      if (e.key === "ArrowDown" && first) { e.preventDefault(); first.focus(); }
      if (e.key === "Enter") { e.preventDefault(); first?.click(); }
    });
    box.addEventListener("keydown", e => {
      const links = [...box.querySelectorAll("a")];
      const i = links.indexOf(document.activeElement);
      if (e.key === "ArrowDown" && links[i + 1]) { e.preventDefault(); links[i + 1].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); (links[i - 1] ?? input).focus(); }
      if (e.key === "Escape") { closeResults(); input.focus(); }
    });
    box.addEventListener("click", e => { if (e.target.closest("a")) closeResults(); });
    document.addEventListener("click", e => { if (!e.target.closest(".search")) closeResults(); });
  }
}

/* ---------- Image lightbox: article images open at full size when clicked ---------- */

{
  const imgs = document.querySelectorAll(".article img");

  if (imgs.length) {
    // A native <dialog> handles Escape, focus and the rest of the page for us.
    const dialog = document.createElement("dialog");
    dialog.className = "lightbox";
    dialog.setAttribute("aria-label", "Enlarged image");
    const big = document.createElement("img");
    const close = document.createElement("button");
    close.type = "button";
    close.className = "lightbox-close";
    close.setAttribute("aria-label", "Close image");
    close.textContent = "×";
    dialog.append(big, close);
    document.body.append(dialog);

    let opener = null;
    const open = img => {
      opener = img;
      big.src = img.currentSrc || img.src;
      big.alt = img.alt;
      document.body.style.overflow = "hidden";
      dialog.showModal();
      close.focus();
    };

    dialog.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      big.removeAttribute("src");
      document.body.style.overflow = "";
      opener?.focus();
    });

    for (const img of imgs) {
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.title = "Click to enlarge";
      img.addEventListener("click", e => { e.preventDefault(); open(img); });
      img.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(img); }
      });
    }
  }
}
