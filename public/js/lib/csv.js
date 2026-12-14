// CSV with quoting and protection against spreadsheet formulas.

function cell(v) {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** columns: [{key, label}] or plain strings. rows: array of objects. */
export function toCSV(columns, rows) {
  const cols = columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
  const lines = [cols.map((c) => cell(c.label)).join(',')];
  for (const r of rows) lines.push(cols.map((c) => cell(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}
