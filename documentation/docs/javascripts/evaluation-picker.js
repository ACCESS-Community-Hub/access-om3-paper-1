// "Evaluations" picker in the header: the latest evaluation of each experiment, newest run first, with a search box
// and the same filters as the Experiments page of access-om3-configs (components, resolution, forcing, type tick boxes,
// and "Show deleted": experiments whose output has been deleted are hidden until it is ticked; their evaluations
// remain); and on an older evaluation, a box linking to the latest one.
//
// Not loaded by mkdocs.yml: Read the Docs injects it into every page of every version, old builds included,
// with its Custom Script addon (Settings > Addons > Custom Script, URL
// /latest/javascripts/evaluation-picker.js, i.e. this file as built from main). So it brings its own styles.
//
// Evaluations: the list of versions comes from Read the Docs Addons. A script injected this way may load after the
// readthedocs-addons-data-ready event, so it also reads window.ReadTheDocsEventData; and .data() needs the
// readthedocs-addons-api-version meta tag, which old builds lack, so the script adds it. Evaluation tags are named
// <experiment>-<YYYY.MM.NNN>; for each experiment only the highest is listed. Branches, pull requests, latest/stable
// and older tags are left out.
//
// Categories and run dates: from experiments.yaml of access-om3-configs (the file behind its Experiments page), matched
// by the evaluation link of each entry, else by name. An experiment that isn't there is categorised from its name
// (e.g. MC_25km_jra_iaf+wombatlite -> 25 km, JRA-IAF, MOM6 + CICE + WOMBATLite) and dated by its evaluation release.
(function () {
  "use strict";
  var EXPERIMENTS_YAML = "https://raw.githubusercontent.com/ACCESS-NRI/access-om3-configs/main/documentation/docs/pages/experiments.yaml";
  var JS_YAML = "https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js";
  var TAG = /^(.+)-(\d{4})\.(\d{2})\.(\d{3})$/;
  var FILTERS = ["Components", "Resolution", "Forcing"];
  var TYPES = ["Release", "Dev", "Sensitivity"];  // as on the Experiments page; an experiment not in experiments.yaml has none
  var versions = null, configs = null, latest = null, current = null, newestFirst = true;
  var CSS =
    ".eval-picker{position:relative;margin:0 .6rem}" +
    ".eval-picker__btn{font:inherit;font-size:.7rem;font-weight:700;color:inherit;background:var(--md-default-fg-color--lightest,rgba(255,255,255,.12));" +
    "border:0;border-radius:.1rem;padding:.3rem .6rem;cursor:pointer;white-space:nowrap}" +
    ".eval-picker__panel{position:absolute;right:0;top:2.2rem;z-index:5;width:36rem;max-width:94vw;padding:.6rem;box-sizing:border-box;" +
    "background:var(--md-default-bg-color);color:var(--md-default-fg-color);border-radius:.2rem;box-shadow:var(--md-shadow-z2)}" +
    ".eval-picker__bar{display:flex;flex-wrap:wrap;gap:.4rem .8rem;align-items:center;font-size:.62rem;font-weight:700}" +
    ".eval-picker__bar label{display:flex;gap:.3rem;align-items:center}" +
    ".eval-picker__q,.eval-picker__bar select{font:inherit;font-weight:400;font-size:.65rem;padding:.25rem .4rem;color:var(--md-default-fg-color);" +
    "background:var(--md-default-bg-color);border:.05rem solid var(--md-default-fg-color--light);border-radius:.1rem}" +
    ".eval-picker__q{width:100%;box-sizing:border-box;font-size:.7rem;padding:.35rem .5rem}" +
    ".eval-picker__head{display:flex;justify-content:space-between;margin-top:.5rem;font-size:.6rem;opacity:.75}" +
    ".eval-picker__sort{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline dotted}" +
    ".eval-picker__list{list-style:none;margin:.3rem 0 0;padding:0;max-height:55vh;overflow-y:auto;font-size:.65rem}" +
    ".eval-picker__list a{display:grid;grid-template-columns:1fr auto auto;gap:.8rem;padding:.3rem .4rem;border-radius:.1rem;color:var(--md-typeset-a-color)}" +
    ".eval-picker__list a:hover{background:var(--md-default-fg-color--lightest)}" +
    ".eval-picker__list small{opacity:.7;white-space:nowrap;color:var(--md-default-fg-color)}" +
    ".eval-picker__list .eval-picker--here{font-weight:700}" +
    ".eval-picker__none{padding:.3rem .4rem;opacity:.7}" +
    ".eval-picker__ticks{display:flex;gap:.5rem;align-items:center}.eval-picker__ticks label,.eval-picker__bar .eval-picker__del{font-weight:400}" +
    ".eval-picker__gone{font-style:italic;opacity:.7;font-weight:400}";

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // The newest evaluation of each experiment: {name, slug (without the release), release, key, url}
  function pick(list) {
    var best = {};
    list.forEach(function (v) {
      var m = v && v.type === "tag" && TAG.exec(v.verbose_name);
      if (!m) return;
      var key = +m[2] * 1e6 + +m[3] * 1e3 + +m[4];
      if (!best[m[1]] || key > best[m[1]].key) best[m[1]] = {
        name: m[1], slug: String(v.slug).replace(/-\d{4}\.\d{2}\.\d{3}$/, ""), release: m[2] + "." + m[3] + "." + m[4],
        month: m[2] + "-" + m[3], key: key, url: v.urls.documentation };
    });
    return Object.keys(best).map(function (k) { return best[k]; });
  }

  // Categories read from a run's name, written as experiments.yaml writes them
  function fromName(name) {
    var s = name.toLowerCase(), res = /(\d+)km/.exec(s), f = /(jra|era)5?_(iaf|ryf)/.exec(s), mc = /(?:^|[^a-z])mc(w?)[_-]/.exec(s);
    var comps = (mc ? ["MOM6", "CICE"].concat(mc[1] ? ["WW3"] : []) : []).concat(s.indexOf("wombat") >= 0 ? ["WOMBATLite"] : []);
    return { Resolution: res ? +res[1] + " km" : "", Forcing: f ? f[1].toUpperCase() + "-" + f[2].toUpperCase() : "", Components: comps.join(" + ") };
  }

  function day(d) { return d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d) : ""; }

  // Join the evaluations with experiments.yaml
  function build() {
    if (!versions) return;
    var bySlug = {}, byName = {};
    (configs || []).forEach(function (x) {
      if (!x || !x.experiment) return;
      var m = /readthedocs\.io\/([^/]+?)-\d{4}\.\d{2}\.\d{3}\/?$/.exec(x.evaluation || "");
      if (m) bySlug[m[1].toLowerCase()] = x;
      byName[String(x.experiment).toLowerCase()] = x;
    });
    latest = pick(versions).map(function (e) {
      var x = bySlug[e.slug.toLowerCase()] || byName[e.name.toLowerCase()];
      var tags = x && x.nominal_resolution && x.forcing && Array.isArray(x.components)
        ? { Resolution: x.nominal_resolution, Forcing: x.forcing, Components: x.components.join(" + ") } : fromName(e.name);
      e.tags = tags;
      e.type = x && x.type || "";
      e.deleted = !!(x && x.deleted);
      e.date = x && x.date ? day(x.date) : "";
      e.sortDate = e.date || e.month;  // not in experiments.yaml: the month of its evaluation instead
      e.text = [e.name, e.release, e.date, tags.Resolution, tags.Forcing, tags.Components, e.type, x && x.description || ""].join(" ").toLowerCase();
      return e;
    });
  }

  function sorted(list) {
    return list.slice().sort(function (a, b) {
      var c = a.sortDate < b.sortDate ? -1 : a.sortDate > b.sortDate ? 1 : a.name.localeCompare(b.name);
      return newestFirst ? -c : c;
    });
  }

  function options(name) {
    var seen = {};
    latest.forEach(function (e) { if (e.tags[name]) seen[e.tags[name]] = 1; });
    var vals = Object.keys(seen);
    vals.sort(name === "Resolution" ? function (a, b) { return parseFloat(a) - parseFloat(b); } : undefined);
    return vals.map(function (v) { return "<option>" + esc(v) + "</option>"; }).join("");
  }

  // Type tick boxes, all ticked, for the types the listed experiments have
  function typeTicks() {
    var have = TYPES.filter(function (t) { return latest.some(function (e) { return e.type === t; }); });
    return have.length ? '<span class="eval-picker__ticks">Type ' + have.map(function (t) {
      return '<label><input type="checkbox" data-filter="Type" value="' + t + '" checked> ' + t + "</label>";
    }).join("") + "</span>" : "";
  }

  function render() {
    var header = document.querySelector(".md-header__inner");
    if (!latest || !latest.length || !header) return;
    var old = header.querySelector(".eval-picker");
    if (old) old.remove();  // rebuilt when experiments.yaml arrives
    if (!document.getElementById("eval-picker-css")) {
      var style = document.createElement("style");
      style.id = "eval-picker-css"; style.textContent = CSS; document.head.appendChild(style);
    }
    var box = document.createElement("div");
    box.className = "eval-picker";
    box.innerHTML = '<button type="button" class="eval-picker__btn" aria-expanded="false">Evaluations ▾</button>' +
      '<div class="eval-picker__panel" hidden>' +
      '<input type="search" class="eval-picker__q" autocomplete="off" placeholder="Search experiments… (name, date, description)">' +
      '<div class="eval-picker__bar">' + FILTERS.map(function (f) {
        return "<label>" + f + ' <select data-filter="' + f + '"><option value="">Any</option>' + options(f) + "</select></label>";
      }).join("") + typeTicks() +
      (latest.some(function (e) { return e.deleted; }) ? '<label class="eval-picker__del"><input type="checkbox" data-show="deleted"> Show deleted</label>' : "") +
      "</div>" +
      '<div class="eval-picker__head"><span class="eval-picker__count"></span><button type="button" class="eval-picker__sort"></button></div>' +
      '<ul class="eval-picker__list"></ul></div>';
    header.insertBefore(box, header.querySelector(".md-search"));
    var btn = box.querySelector(".eval-picker__btn"), panel = box.querySelector(".eval-picker__panel"),
        q = box.querySelector("input"), list = box.querySelector("ul"), sortBtn = box.querySelector(".eval-picker__sort"),
        selects = [].slice.call(box.querySelectorAll("select")),
        ticks = [].slice.call(box.querySelectorAll('input[data-filter="Type"]')), showDeleted = box.querySelector('input[data-show="deleted"]');
    function fill() {
      var words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      var shown = sorted(latest).filter(function (e) {
        return words.every(function (w) { return e.text.indexOf(w) >= 0; }) &&
          selects.every(function (s) { return !s.value || e.tags[s.dataset.filter] === s.value; }) &&
          // Type: all ticked lets every experiment through (also one with no type); otherwise only the ticked types
          (ticks.every(function (t) { return t.checked; }) || ticks.some(function (t) { return t.checked && t.value === e.type; })) &&
          (!e.deleted || (showDeleted && showDeleted.checked));
      });
      box.querySelector(".eval-picker__count").textContent = "Showing " + shown.length + " of " + latest.length + " experiments";
      sortBtn.textContent = "Run date " + (newestFirst ? "▼ newest first" : "▲ oldest first");
      list.innerHTML = shown.map(function (e) {
        var here = current && current.name === e.name;
        return '<li><a href="' + esc(e.url) + '"' + (here ? ' class="eval-picker--here"' : "") + "><span>" + esc(e.name) +
          (e.deleted ? ' <span class="eval-picker__gone">(output deleted)</span>' : "") + "</span>" +
          "<small" + (e.date ? "" : ' title="Not in experiments.yaml of access-om3-configs: month of its evaluation"') + ">" +
          esc(e.date || e.month + " (eval.)") + "</small><small>" + esc(e.release) + "</small></a></li>";
      }).join("") || '<li class="eval-picker__none">No matching experiments</li>';
    }
    function open(on) { panel.hidden = !on; btn.setAttribute("aria-expanded", on); if (on) { fill(); q.focus(); } }
    btn.addEventListener("click", function () { open(panel.hidden); });
    q.addEventListener("input", fill);
    selects.concat(ticks, showDeleted ? [showDeleted] : []).forEach(function (s) { s.addEventListener("change", fill); });
    sortBtn.addEventListener("click", function () { newestFirst = !newestFirst; fill(); });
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
    versions = data.versions.active || [];
    current = (data.versions.current && pick([data.versions.current])[0]) || null;
    build(); render(); notice();
  }

  // experiments.yaml (YAML, so js-yaml reads it). If either can't be fetched, the picker works from the names alone.
  function loadConfigs() {
    var s = document.createElement("script");
    s.src = JS_YAML;
    s.onload = function () {
      fetch(EXPERIMENTS_YAML).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (text) { configs = window.jsyaml.load(text) || []; build(); render(); })
        .catch(function (err) { console.warn("evaluation-picker: no experiments.yaml from access-om3-configs:", err); });
    };
    document.head.appendChild(s);
  }

  if (!document.querySelector('meta[name="readthedocs-addons-api-version"]')) {
    var meta = document.createElement("meta");
    meta.name = "readthedocs-addons-api-version"; meta.content = "1";
    document.head.appendChild(meta);
  }
  document.addEventListener("readthedocs-addons-data-ready", function (event) { use(event.detail.data()); });
  if (window.ReadTheDocsEventData) use(window.ReadTheDocsEventData.data());
  loadConfigs();
  // Material's instant navigation replaces the page content: put the picker and notice back each time.
  if (window.document$) document$.subscribe(function () {
    if (!document.querySelector(".md-header__inner .eval-picker")) render();
    notice();
  });
})();
