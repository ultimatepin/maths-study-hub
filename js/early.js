/* Runs before anything is drawn (a classic script): theme, text size and the MathJax settings. */
(function () {
  var root = document.documentElement;
  try {
    var prefs = (JSON.parse(localStorage.getItem("mathshub.v1") || "{}") || {}).prefs || {};
    if (prefs.theme === "light" || prefs.theme === "dark") root.setAttribute("data-theme", prefs.theme);
    if (Number(prefs.size) >= 12 && Number(prefs.size) <= 24) root.style.setProperty("--base", Number(prefs.size) + "px");
  } catch (e) { /* storage blocked or unreadable: defaults */ }
  // MathJax 3.2.2, self-hosted. Nothing is typeset until a page asks for it (core.js, typeset).
  window.mjReady = new Promise(function (ready, failed) {
    window.MathJax = {
      tex: { inlineMath: [["$", "$"]], displayMath: [["$$", "$$"]], processEscapes: true, tags: "none" },
      svg: { fontCache: "global" },
      options: { enableMenu: false, ignoreHtmlClass: "tex-off", processHtmlClass: "tex-on" },
      startup: {
        typeset: false,
        ready: function () { window.MathJax.startup.defaultReady(); window.MathJax.startup.promise.then(ready, failed); }
      }
    };
    var s = document.createElement("script");
    s.src = "vendor/mathjax/tex-svg-full.js";
    s.async = true;
    s.onerror = function () { failed(new Error("MathJax did not load")); };
    document.head.appendChild(s);
  });
  var show = function () { root.classList.remove("mj-wait"); };
  window.mjReady.then(show, show);
})();
