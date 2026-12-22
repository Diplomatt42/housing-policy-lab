const glyphs = {
  left:'M14.5 5 7.5 12l7 7',right:'m9 5 7 7-7 7',down:'m5 9 7 7 7-7',up:'m5 15 7-7 7 7',
  arrow:'M4 12h16m-6-6 6 6-6 6', pop:'M6 18 18 6M7 6h11v11',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.2',
  settings:'M3 6h4m4 0h10M3 18h10m4 0h4M3 12h12m4 0h2M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M19 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  menu:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',
  x:'M5 5l14 14M19 5 5 19',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  layers:'m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
  multi:'M2 21V8l6-5 6 5v13M11 5l3-2 7 5v13H2M6 11h1m3 0h.5M6 15h1m3 0h.5M17 11h.5M17 15h.5',
  home:'m2 11 9-8 9 8M5 9v12h12V9M9 21v-7h4v7m4-6 2-2 3 3v5h-5',
  car:'M4 10l2-6h12l2 6m-16 0h16l2 3v5H2v-5zM4 18v3m16-3v3M6 14h2m8 0h2',
  receipt:'M5 2h14v20l-3.5-2-3.5 2-3.5-2L5 22zM8.5 7h7m-7 4h7m-7 4h3',
  train:'M5 4q0-2 7-2t7 2v12q0 2-2 2H7q-2 0-2-2zM5 11h14M12 3v8m-4 3h.5m7 0h.5M8 18l-3 4m11-4 3 4',
  history:'M3 5v5h5M3 10a9 9 0 1 1 1 7m8-10v6l3 2',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  equal:'M5 9h14M5 15h14', swap:'M3 8h17l-4-4M21 16H4l4 4',
  play:'M7 4v16l13-8z',pause:'M8 5v14m8-14v14',check:'m4 12 5 5L20 6',
  scrub:'m7 8-4 4 4 4m10-8 4 4-4 4M12 5v14',
  star:'m12 2 3 6.5 7 .9-5 5 .9 7L12 18l-6 3.4 1-7-5-5 7-.9z',
  book:'M12 6c-3-2-6-2-10-2v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2zm0 0v15',
  target:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.1',
  expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2'
};

export function icon(name,size=18) {
  return `<svg class="icon i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
}

export function brand() {
  return `<span class="wordmark"><svg viewBox="0 0 40 36" width="36" height="33" fill="currentColor" aria-hidden="true"><path d="M1 13 15 2l14 11v20H18V20h-6v13H1z"/><path opacity=".56" d="m19 3 5-3 15 12v21h-7V11z"/></svg><span>Housing Policy Lab</span></span>`;
}

const round = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const decimal = new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const exact = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const pct = new Intl.NumberFormat('en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
export const integer = n => round.format(n);
export const detail = n => exact.format(n);
export const plain = n => decimal.format(n);
export const sign = n => n>0 ? '+' : n<0 ? '−' : '';
export function show(n,metric='change',signed=metric!=='total') {
  if (n == null || !Number.isFinite(n)) return 'Unavailable';
  const abs = Math.abs(n);
  const small = metric==='rate' ? 0.1 : 1;
  const body = abs>0 && abs<small ? '<' + small : metric==='rate' ? pct.format(abs) : integer(abs);
  return (signed ? sign(n) : '') + body + (metric==='rate' ? '%' : '');
}
export function compact(n,rate=false) {
  const a = Math.abs(n);
  if (rate) return plain(n)+'%';
  return a>=1000000 ? plain(n/1000000)+'m' : a>=1000 ? plain(n/1000)+'k' : plain(n);
}
export function metricLabel(metric) {
  return metric==='rate' ? 'Change from baseline' : metric==='total' ? 'Total units authorized' : 'Added units authorized';
}
export function direction(r,metric) {
  if (metric==='total') return 'homes permitted';
  if (r.change===0) return metric==='rate' ? 'change in homes permitted' : 'additional homes permitted';
  return (r.change<0?'fewer':'more') + ' homes permitted';
}
export function description(r,metric) {
  if (metric!=='total' && r.change===0) return 'No change in homes permitted';
  return show(r[metric],metric,false)+' '+direction(r,metric);
}
export const escapeText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const clamp = (value, lo, hi) => Math.max(lo,Math.min(value,hi));
