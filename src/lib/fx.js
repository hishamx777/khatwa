// الحركات الصغيرة: اهتزاز، وكونفيتي، وتوست، وموجة على الزراير.
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function haptic(p = 8) { try { navigator.vibrate && navigator.vibrate(p); } catch { /* مش مدعوم */ } }

export function confetti(el) {
  if (reduced() || !el) return;
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const cols = ['#12a150', '#3fbe72', '#86d9a6', '#1f6feb', '#ffb400'];
  for (let n = 0; n < 26; n++) {
    const c = document.createElement('i');
    c.className = 'conf';
    const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 110;
    Object.assign(c.style, { left: cx + 'px', top: cy + 'px', background: cols[n % cols.length] });
    c.style.setProperty('--x', Math.cos(a) * d + 'px');
    c.style.setProperty('--y', Math.sin(a) * d + 40 + 'px');
    c.style.setProperty('--r', Math.random() * 540 - 270 + 'deg');
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 1200);
  }
}

let toastT = 0;
export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
}

// بيمسح آخر رسالة من الصفحة (ممكن تبقى فيها اسم عادة) لما الحساب يتقفل
export function clearToast() {
  clearTimeout(toastT);
  const t = document.getElementById('toast');
  if (t) t.remove();
}

export function installRipple() {
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || b.classList.contains('cell') || reduced()) return;
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height);
    const w = document.createElement('span');
    w.className = 'ripple';
    Object.assign(w.style, { width: s + 'px', height: s + 'px', left: e.clientX - r.left - s / 2 + 'px', top: e.clientY - r.top - s / 2 + 'px' });
    b.appendChild(w);
    setTimeout(() => w.remove(), 600);
  });
}
