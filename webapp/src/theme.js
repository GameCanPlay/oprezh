// Témakezelés: dark az alapértelmezett. A választást localStorage-ban tároljuk.
const KEY = 'oprezh-theme';

export function getInitialTheme() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* localStorage nem elérhető */
  }
  return 'dark'; // alapértelmezett
}

export function applyTheme(theme) {
  // dark esetén nincs attribútum (a :root alap a dark), light esetén data-theme="light"
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* ignoráljuk */
  }
}
