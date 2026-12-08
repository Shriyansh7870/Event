// Reads a WhatsApp provider's "sent" sheet into rows the server can match to passes.
// Works with the app's own "passes to send" Excel (Pass Code / Pass Link columns) and with other layouts:
// pass links and pass codes are found in any cell; Employee ID, mobile and a delivery status by their headers.

const norm = (v) => String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
const LINK_RE = /\/p#([\w-]+\.[\w-]+\.[\w-]+)/;
const CODE_RE = /\bTFX-[2-9A-HJ-NP-Z]{6}\b/i;
// With a status column, only rows that say the message went out count; anything else (failed, pending, blank) is skipped.
const OK_RE = /deliver|read|seen|sent|success/i;
const FAILED_RE = /fail|error|undeliver|not\s*(sent|deliver)|invalid|block|reject|pending|queued/i;
const sentOk = (v) => OK_RE.test(v) && !FAILED_RE.test(v);

/** A mobile Excel showed as 9.18959E+11 keeps only its first digits: returns them (without 91) to narrow a name match. */
function scientificPrefix(v) {
  const m = String(v).trim().match(/^(\d)\.(\d+)E\+(\d+)$/i);
  if (!m) return null;
  const digits = m[1] + m[2];
  const length = Number(m[3]) + 1;
  return length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
}

function columnKind(header) {
  const h = norm(header);
  if (!h) return null;
  if (['name', 'fullname', 'employeename', 'customername', 'contactname', 'recipientname', 'attendee', 'attendeename'].includes(h)) return 'name';
  if (h.includes('link') || h.includes('url')) return 'link';
  if (h === 'passcode' || h === 'code' || h === 'passno' || h === 'passnumber') return 'code';
  if ((h.includes('emp') || h.includes('staff')) && /id|code|no|number/.test(h)) return 'employeeCode';
  if (/phone|mobile|whatsapp|contact|recipient/.test(h) || h === 'number' || h === 'to') return 'phone';
  if (h.includes('status') || h === 'result') return 'status';
  return null;
}

/**
 * @param aoa rows of cells (first sheet)
 * @param firstRow spreadsheet row number of aoa[0]
 * @returns {{ rows: Array<{row, token, code, employeeCode, phone, failed}>, columns: Record<string, string> }}
 */
export function parseSentList(aoa, firstRow = 1) {
  // Header row: the first of the top 10 rows that names at least one column we know.
  let headerIndex = -1;
  const cols = {};
  for (let i = 0; i < Math.min(aoa.length, 10) && headerIndex === -1; i++) {
    (aoa[i] || []).forEach((cell, c) => {
      const kind = columnKind(cell);
      if (kind && cols[kind] == null) cols[kind] = c;
    });
    if (Object.keys(cols).length) headerIndex = i;
  }
  const columns = Object.fromEntries(Object.entries(cols).map(([k, c]) => [k, String(aoa[headerIndex][c]).trim()]));
  const rows = [];
  for (let i = headerIndex + 1; i < aoa.length; i++) {
    const r = aoa[i] || [];
    if (!r.some((v) => String(v ?? '').trim())) continue;
    const cell = (kind) => (cols[kind] != null ? String(r[cols[kind]] ?? '').trim() : '');
    const all = r.map((v) => String(v ?? ''));
    const token = (cell('link').match(LINK_RE) || all.map((v) => v.match(LINK_RE)).find(Boolean) || [])[1] || '';
    const code = (cell('code').match(CODE_RE) || all.map((v) => v.match(CODE_RE)).find(Boolean) || [])[0] || '';
    // Excel cells hold the full number; a CSV saved from Excel may hold only "9.18959E+11".
    const rawPhone = cols.phone != null ? r[cols.phone] : '';
    const prefix = typeof rawPhone === 'number' ? null : scientificPrefix(rawPhone);
    rows.push({
      row: firstRow + i,
      token,
      code: code.toUpperCase(),
      employeeCode: cell('employeeCode'),
      phone: prefix == null ? (typeof rawPhone === 'number' ? rawPhone.toFixed(0) : cell('phone')) : '',
      phonePrefix: prefix || '',
      name: cell('name'),
      failed: cols.status != null && !sentOk(cell('status')),
    });
  }
  const usable = (x) => x.token || x.code || x.employeeCode || x.phone || x.name;
  return {
    rows: rows.filter(usable),
    skipped: rows.filter((x) => !usable(x)).map((x) => x.row),
    shortPhones: rows.filter((x) => x.phonePrefix).length, // mobiles saved as 9.18959E+11
    columns,
  };
}
