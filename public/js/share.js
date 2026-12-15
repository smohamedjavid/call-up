// Share cards drawn on a canvas (1200 x 630), saved as PNG. No data leaves the browser.
import { h, downloadBlob, copyText, toast } from './dom.js';
import { icon } from './icons.js';

const INK = '#17332B', PAPER = '#DCE6DD', RED = '#BE2219', GREY = '#43584F', PANEL = '#F6F7F2';

async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('900 100px "Big Shoulders Display"'),
      document.fonts.load('600 30px "Overpass"'),
      document.fonts.load('400 30px "Overpass"'),
    ]);
  } catch { /* system fonts will do */ }
}

function ticketShape(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h / 2 - r);
  ctx.arc(x + w, y + h / 2, r, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h / 2 + r);
  ctx.arc(x, y + h / 2, r, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
}

function wrap(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = `${lines[maxLines - 1].replace(/.{0,2}$/, '')}...`; }
  return lines;
}

/**
 * spec: { big, unit, title, lines: [string], url }
 * big is the red number on the stub, title is the token or finding.
 */
export async function drawCard(canvas, spec) {
  await fontsReady();
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  const m = 48;
  ctx.fillStyle = PANEL;
  ticketShape(ctx, m, m, W - 2 * m, H - 2 * m - 54, 26);
  ctx.fill();
  // perforation
  const stubW = 380;
  ctx.strokeStyle = GREY; ctx.lineWidth = 3; ctx.setLineDash([12, 10]);
  ctx.beginPath(); ctx.moveTo(m + stubW, m + 30); ctx.lineTo(m + stubW, H - m - 54 - 30); ctx.stroke();
  ctx.setLineDash([]);
  // stub: the number
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  ctx.fillStyle = RED;
  let size = 230;
  ctx.font = `900 ${size}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  while (ctx.measureText(spec.big).width > stubW - 70 && size > 80) { size -= 8; ctx.font = `900 ${size}px "Big Shoulders Display", "Arial Narrow", sans-serif`; }
  ctx.fillText(spec.big, m + stubW / 2, m + 70 + 230 * 0.72);
  ctx.fillStyle = INK; ctx.font = '600 38px "Overpass", sans-serif';
  ctx.fillText(spec.unit, m + stubW / 2, m + 70 + 230 * 0.72 + 58);
  // body
  ctx.textAlign = 'left';
  const bx = m + stubW + 56, bw = W - m - bx - 56;
  ctx.fillStyle = INK;
  let ts = 96;
  ctx.font = `900 ${ts}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  let tl = wrap(ctx, spec.title, bw, 2);
  while ((tl.length > 1 || ctx.measureText(tl[0]).width > bw) && ts > 56) { ts -= 6; ctx.font = `900 ${ts}px "Big Shoulders Display", "Arial Narrow", sans-serif`; tl = wrap(ctx, spec.title, bw, 2); }
  let y = m + 40 + ts * 0.9;
  for (const l of tl) { ctx.fillText(l, bx, y); y += ts * 0.95; }
  y += 14;
  ctx.font = '400 34px "Overpass", sans-serif';
  for (const line of spec.lines) for (const l of wrap(ctx, line, bw, 3)) { ctx.fillText(l, bx, y); y += 46; }
  // footer
  ctx.fillStyle = INK; ctx.font = '600 28px "Overpass", sans-serif';
  ctx.fillText('Call-Up. Data by CoinGecko API', m, H - 30);
  ctx.textAlign = 'right'; ctx.fillStyle = GREY; ctx.font = '400 26px "Overpass", sans-serif';
  ctx.fillText(spec.url || '', W - m, H - 30);
}

let current = null;

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
const fileName = () => `call-up-${(current && current.spec.file) || 'card'}.png`;
const isTouch = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
function canShareFile(blob) {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File([blob], 'call-up.png', { type: 'image/png' })] }); } catch { return false; }
}
/** What the share button will do on this device, so its label can say so. Touch screens with file sharing open the share sheet. */
const sharesDirectly = () => isTouch() && typeof navigator.canShare === 'function' && typeof navigator.share === 'function';

async function shareFile(blob) {
  const { spec, link } = current;
  const file = new File([blob], fileName(), { type: 'image/png' });
  try {
    await navigator.share({ files: [file], title: spec.title, text: `${spec.title} Data by CoinGecko API.`, url: link });
    return true;
  } catch (e) {
    return e && e.name === 'AbortError'; // closing the share sheet is not a failure
  }
}

export async function openShare(spec, link) {
  const dialog = document.getElementById('share-dialog');
  const canvas = document.getElementById('share-canvas');
  current = { spec, link };
  await drawCard(canvas, { ...spec, url: spec.url || location.host });
  if (sharesDirectly()) {
    const blob = await toBlob(canvas);
    if (blob && canShareFile(blob) && await shareFile(blob)) return;
  }
  if (!dialog.open) dialog.showModal();
}

/** The button that starts a share. On a touch screen it opens the share sheet with the picture; elsewhere it shows the picture to download. */
export function shareButton(spec, link, { label } = {}) {
  const direct = sharesDirectly();
  const text = direct ? 'Share picture' : 'Preview share picture';
  return h('button', { class: 'btn', type: 'button', onclick: () => openShare(spec, link), 'aria-label': label ? `${text} for ${label}` : text },
    icon('share'), text);
}

export function wireShareDialog() {
  const dialog = document.getElementById('share-dialog');
  const canvas = document.getElementById('share-canvas');
  const save = document.getElementById('share-save');
  const share = document.getElementById('share-send');
  save.prepend(icon('download'));
  share.prepend(icon('share'));
  document.getElementById('share-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // the share-sheet button only shows where the browser can share a picture file
  share.hidden = !(typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && canShareFile(new Blob(['x'], { type: 'image/png' })));
  share.addEventListener('click', async () => {
    const blob = await toBlob(canvas);
    if (!blob) { toast('Could not make the picture. Try again.'); return; }
    await shareFile(blob);
  });
  save.addEventListener('click', async () => {
    const blob = await toBlob(canvas);
    if (!blob) { toast('Could not make the picture. Try again.'); return; }
    downloadBlob(fileName(), blob);
    toast(`Downloaded ${fileName()}.`);
  });
  document.getElementById('share-copy').addEventListener('click', async () => {
    const ok = await copyText((current && current.link) || location.href);
    toast(ok ? 'Link copied.' : 'Could not copy. Select the address bar and copy it.');
  });
}
