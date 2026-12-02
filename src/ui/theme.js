export function setupTheme(theme) {
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  try {
    theme.value = localStorage.getItem("rail-theme") || "auto";
  } catch {}
  function applyTheme() {
    const light =
      theme.value === "day" || (theme.value === "auto" && !systemTheme.matches);
    document.documentElement.dataset.theme = light ? "day" : "night";
    document.querySelector('meta[name="theme-color"]').content = light
      ? "#f7faf7"
      : "#101922";
  }
  theme.onchange = () => {
    try {
      localStorage.setItem("rail-theme", theme.value);
    } catch {}
    applyTheme();
  };
  systemTheme.addEventListener("change", applyTheme);
  applyTheme();
}
