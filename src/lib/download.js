import { todayKey } from './dates.js';

// بينزّل ملف نسخة احتياطية (متشفر أصلاً). الاسم بيتنضّف من أي حرف ممنوع في أسماء الملفات
export function downloadBackup(file, name, suffix = '') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
  a.download = `khatwa-${String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 40)}-${todayKey()}${suffix}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
