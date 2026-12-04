// الألوان: كل palette = لون أساسي (للإنجاز والأزرار) + لون "النهارده". الدرجات الفاتحة والغامقة بتتحسب من اللون،
// والنص اللي فوقه بيتختار أبيض أو غامق حسب التباين (WCAG)، فأي لون حر بيفضل مقروء.
// القيم بتتحط كـ CSS variables على <html> (CSSOM، فمش محتاجة 'unsafe-inline' في الـ CSP).
export const PALETTES = {
  green: { name: 'أخضر', g: '#12a150', b: '#1f6feb' },
  blue: { name: 'أزرق', g: '#1f6feb', b: '#12a150' },
  purple: { name: 'بنفسجي', g: '#7c3aed', b: '#0ea5e9' },
  teal: { name: 'تركواز', g: '#0d9488', b: '#6366f1' },
  orange: { name: 'برتقالي', g: '#ea580c', b: '#2563eb' },
  pink: { name: 'بمبي', g: '#db2777', b: '#7c3aed' },
  indigo: { name: 'نيلي', g: '#4f46e5', b: '#db2777' },
  slate: { name: 'رمادي', g: '#475569', b: '#0284c7' }
};

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = h => { const [r, g, b] = hex(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const onColor = c => (contrast(c, '#ffffff') >= 3 ? '#ffffff' : '#14181f');

const LIGHT_BG = '#ffffff', DARK_BG = '#0e1014';

// بيرجع { vars, dark, bg }: المتغيرات اللي تتحط، وهل الوضع غامق
export function themeVars(theme, systemDark = false) {
  const t = theme || {};
  const dark = t.mode === 'dark' || (t.mode === 'auto' && systemDark);
  const pal = PALETTES[t.palette] || PALETTES.green;
  const g = t.accent || pal.g, b = pal.b;
  const base = dark ? DARK_BG : LIGHT_BG, far = dark ? '#ffffff' : '#000000';
  // في الغامق اللون الأساسي لو غامق أوي بيتفتّح شوية عشان يبان على الخلفية
  const G = dark && contrast(g, base) < 3 ? mix(g, '#ffffff', 0.3) : g;
  const B = dark && contrast(b, base) < 3 ? mix(b, '#ffffff', 0.3) : b;
  const vars = {
    '--g': G, '--gd': mix(G, far, 0.15),
    '--g1': mix(G, base, 0.78), '--g2': mix(G, base, 0.5), '--g3': mix(G, base, 0.22),
    '--gs': mix(G, base, dark ? 0.84 : 0.94), '--gs2': mix(G, base, dark ? 0.78 : 0.9), '--gk': dark ? mix(G, '#ffffff', 0.45) : mix(G, '#000000', 0.45),
    '--on-g': onColor(G),
    // اللون لما يتستخدم كنص/أيقونة على الخلفية: بيتغمّق (أو يتفتّح في الغامق) لو التباين أقل من 3:1
    '--gt': contrast(G, base) >= 3 ? G : dark ? mix(G, '#ffffff', 0.4) : mix(G, '#000000', 0.45),
    '--b': B, '--bs': mix(B, base, dark ? 0.82 : 0.9), '--bk': dark ? mix(B, '#ffffff', 0.45) : mix(B, '#000000', 0.35),
    '--on-b': onColor(B)
  };
  return { vars, dark, bg: base };
}

const KEYS = Object.keys(themeVars({}).vars);
// الإعداد الافتراضي (أخضر فاتح من غير لون حر) = الـ CSS الأصلي بالظبط، فمش بنحط ولا متغير
const isDefault = t => !t || ((t.palette || 'green') === 'green' && (t.mode || 'light') === 'light' && !t.accent);

export function applyTheme(theme) {
  const root = document.documentElement;
  const sys = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  if (isDefault(theme)) return resetTheme();
  const { vars, dark, bg } = themeVars(theme, sys);
  for (const k of KEYS) root.style.setProperty(k, vars[k]);
  if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
  setMeta(bg);
}
export function resetTheme() {
  const root = document.documentElement;
  for (const k of KEYS) root.style.removeProperty(k);
  delete root.dataset.theme;
  setMeta(LIGHT_BG);
}
function setMeta(c) { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', c); }
