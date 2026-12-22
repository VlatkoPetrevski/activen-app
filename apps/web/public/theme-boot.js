/* global window, document, localStorage */
/* Sets the color scheme before the first paint (no flash of the wrong theme). The app keeps it
   in sync afterwards (src/lib/theme.ts); this file must stay tiny and dependency-free. */
(function () {
  var choice = "auto";
  try {
    choice = localStorage.getItem("activen.appearance") || "auto";
  } catch {
    // Storage blocked (private mode): follow the system.
  }
  var dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  var theme = choice === "auto" ? (dark ? "dark" : "light") : choice;
  if (theme !== "light" && theme !== "dark" && theme !== "sun") theme = "light";
  document.documentElement.setAttribute("data-theme", theme);
})();
