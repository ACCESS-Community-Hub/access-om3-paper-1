// "Evaluations" picker in the header: the latest evaluation of each experiment, with a search box,
// and on an older evaluation a box linking to the latest one.
//
// Not loaded by mkdocs.yml: Read the Docs injects it into every page of every version, old builds included,
// with its Custom Script addon (Settings > Addons > Custom Script, URL
// /latest/javascripts/evaluation-picker.js, i.e. this file as built from main). So it brings its own styles.
//
// The list of versions comes from Read the Docs Addons. A script injected this way may load after the
// readthedocs-addons-data-ready event, so it also reads window.ReadTheDocsEventData; and .data() needs the
// readthedocs-addons-api-version meta tag, which old builds lack, so the script adds it.
// Evaluation tags are named <experiment>-<YYYY.MM.NNN>; for each experiment only the highest is listed.
// Branches, pull requests, latest/stable and older tags are left out.
(function () {
  "use strict";
  var TAG = /^(.+)-(\d{4})\.(\d{2})\.(\d{3})$/;
  var latest = null, current = null;
  var CSS =
    ".eval-picker{position:relative;margin:0 .6rem}" +
    ".eval-picker__btn{font:inherit;font-size:.7rem;font-weight:700;color:inherit;background:var(--md-default-fg-color--lightest,rgba(255,255,255,.12));" +
    "border:0;border-radius:.1rem;padding:.3rem .6rem;cursor:pointer;white-space:nowrap}" +
    ".eval-picker__panel{position:absolute;right:0;top:2.2rem;z-index:5;width:26rem;max-width:90vw;padding:.5rem;" +
    "background:var(--md-default-bg-color);color:var(--md-default-fg-color);border-radius:.2rem;box-shadow:var(--md-shadow-z2)}" +
    ".eval-picker__q{width:100%;box-sizing:border-box;font:inherit;font-size:.7rem;padding:.35rem .5rem;color:var(--md-default-fg-color);" +
    "background:var(--md-default-bg-color);border:.05rem solid var(--md-default-fg-color--light);border-radius:.1rem}" +
    ".eval-picker__list{list-style:none;margin:.4rem 0 0;padding:0;max-height:60vh;overflow-y:auto;font-size:.65rem}" +
    ".eval-picker__list a{display:flex;justify-content:space-between;gap:1rem;padding:.3rem .4rem;border-radius:.1rem;color:var(--md-typeset-a-color)}" +
    ".eval-picker__list a:hover{background:var(--md-default-fg-color--lightest)}" +
    ".eval-picker__list small{opacity:.7;white-space:nowrap}.eval-picker__list .eval-picker--here{font-weight:700}" +
    ".eval-picker__none{padding:.3rem .4rem;opacity:.7}";

  function pick(versions) {
    var best = {};
    versions.forEach(function (v) {
      var m = v && v.type === "tag" && TAG.exec(v.verbose_name);
      if (!m) return;
      var key = +m[2] * 1e6 + +m[3] * 1e3 + +m[4];
      if (!best[m[1]] || key > best[m[1]].key) best[m[1]] = { name: m[1], release: m[2] + "." + m[3] + "." + m[4], key: key, url: v.urls.documentation };
    });
    return Object.keys(best).sort(function (a, b) { return best[b].key - best[a].key || a.localeCompare(b); }).map(function (k) { return best[k]; });
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function render() {
    var header = document.querySelector(".md-header__inner");
    if (!latest || !latest.length || !header || header.querySelector(".eval-picker")) return;
    if (!document.getElementById("eval-picker-css")) {
      var style = document.createElement("style");
      style.id = "eval-picker-css"; style.textContent = CSS; document.head.appendChild(style);
    }
    var box = document.createElement("div");
    box.className = "eval-picker";
    box.innerHTML = '<button type="button" class="eval-picker__btn" aria-expanded="false">Evaluations ▾</button>' +
      '<div class="eval-picker__panel" hidden><input type="search" class="eval-picker__q" autocomplete="off" ' +
      'placeholder="Search experiments… (' + latest.length + ')"><ul class="eval-picker__list"></ul></div>';
    header.insertBefore(box, header.querySelector(".md-search"));
    var btn = box.querySelector("button"), panel = box.querySelector(".eval-picker__panel"),
        q = box.querySelector("input"), list = box.querySelector("ul");
    function fill() {
      var words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      var shown = latest.filter(function (e) { var s = (e.name + " " + e.release).toLowerCase(); return words.every(function (w) { return s.indexOf(w) >= 0; }); });
      list.innerHTML = shown.map(function (e) {
        var here = current && current.name === e.name;
        return '<li><a href="' + esc(e.url) + '"' + (here ? ' class="eval-picker--here"' : "") + "><span>" + esc(e.name) + "</span><small>" + esc(e.release) + "</small></a></li>";
      }).join("") || '<li class="eval-picker__none">No matching experiments</li>';
    }
    function open(on) { panel.hidden = !on; btn.setAttribute("aria-expanded", on); if (on) { fill(); q.focus(); } }
    btn.addEventListener("click", function () { open(panel.hidden); });
    q.addEventListener("input", fill);
    q.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") open(false);
      if (ev.key === "Enter") { var a = list.querySelector("a"); if (a) location.href = a.href; }
    });
    document.addEventListener("click", function (ev) { if (!box.contains(ev.target)) open(false); });
  }

  // On an older evaluation of an experiment, say so above the page and link the latest one.
  function notice() {
    if (!current || !latest || document.querySelector(".eval-picker__older")) return;
    var newest = latest.filter(function (e) { return e.name === current.name; })[0];
    var main = document.querySelector(".md-content__inner");
    if (!newest || newest.key === current.key || !main) return;
    var div = document.createElement("div");
    div.className = "admonition warning eval-picker__older";
    div.innerHTML = '<p class="admonition-title">Older evaluation</p><p>This is release ' + esc(current.release) +
      " of this experiment's evaluation. The latest is <a href=\"" + esc(newest.url) + '">' + esc(newest.release) + "</a>.</p>";
    main.insertBefore(div, main.firstChild);
  }

  function use(data) {
    if (!data || !data.versions) return;
    latest = pick(data.versions.active || []);
    current = (data.versions.current && pick([data.versions.current])[0]) || null;
    render(); notice();
  }

  if (!document.querySelector('meta[name="readthedocs-addons-api-version"]')) {
    var meta = document.createElement("meta");
    meta.name = "readthedocs-addons-api-version"; meta.content = "1";
    document.head.appendChild(meta);
  }
  document.addEventListener("readthedocs-addons-data-ready", function (event) { use(event.detail.data()); });
  if (window.ReadTheDocsEventData) use(window.ReadTheDocsEventData.data());
  // Material's instant navigation replaces the page content: put the picker and notice back each time.
  if (window.document$) document$.subscribe(function () { render(); notice(); });
})();
