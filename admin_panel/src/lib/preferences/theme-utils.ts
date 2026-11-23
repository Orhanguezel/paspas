// src/lib/preferences/theme-utils.ts


export function applyThemeMode(value: "light" | "dark") {
  const doc = document.documentElement;
  if (doc.hasAttribute("data-panel-theme")) return;
  doc.classList.add("disable-transitions");
  doc.classList.toggle("dark", value === "dark");
  requestAnimationFrame(() => {
    doc.classList.remove("disable-transitions");
  });
}

export function applyThemePreset(value: string) {
  if (document.documentElement.hasAttribute("data-panel-theme")) return;
  document.documentElement.setAttribute("data-theme-preset", value);
}
