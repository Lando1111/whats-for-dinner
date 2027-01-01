// The household's aisle guide: scan the aisle sign at your shop (read on this phone, no AI), check what
// it read, fix anything, save. The shopping list then groups items by aisle. Only the owner can change it.
import { useState } from 'preact/hooks';
import { loadPhoto, readBoxes, stopReading } from '../lib/ocr.js';
import { parseSign, suggestNames, knownHeading, validAisle } from '../lib/aisleread.js';
import { PickPhoto } from '../PickPhoto.jsx';
import { useBack } from '../lib/back.js';
import { Icon } from '../icons.jsx';

let nextId = 1;
const row = (heading, aisle) => ({ id: nextId++, heading, aisle: aisle ?? '' });
const tidyAisle = (a) => String(a ?? '').trim().toLowerCase();
const byAisle = (a, b) => (a === 'front' ? -1 : b === 'front' ? 1 : Number(a) - Number(b));
const title = (k) => (k === 'front' ? 'Front of store' : `Aisle ${k}`);

export function AisleGuide({ guide, canEdit, onSave, onClose }) {
  const [rows, setRows] = useState(() => Object.entries(guide?.items || {}).map(([h, a]) => row(h, a)));
  const [names, setNames] = useState(() => ({ ...(guide?.names || {}) }));
  const [reading, setReading] = useState(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  // Back is easy to brush by accident, and a scan takes a while to check.
  const asSaved = (list, n) => JSON.stringify([list.map((r) => [r.heading, r.aisle]), n]);
  const [first] = useState(() => asSaved(rows, names));
  useBack(() => { if (asSaved(rows, names) !== first && !window.confirm('Close without saving the aisle guide?')) return false; onClose(); });

  async function scan(files) {
    setErr('');
    try {
      const found = [];
      for (let i = 0; i < files.length; i++) {
        setReading({ stage: 'setup', progress: 0, page: i + 1, pages: files.length });
        const photo = await loadPhoto(files[i]);
        const quad = [[0, 0], [photo.width, 0], [photo.width, photo.height], [0, photo.height]];
        const [res] = await readBoxes(photo, [{ kind: 'sign', quad }], (p) => setReading({ ...p, page: i + 1, pages: files.length }));
        found.push(...parseSign(res.lines.map((l) => l.text)));
      }
      if (!found.length) { setErr("Couldn't find any aisles in that photo. Try again closer, straight on, with the whole sign in view."); return; }
      // A scanned heading replaces one already on the list (a later photo is usually the clearer one).
      setRows((cur) => {
        const keep = cur.filter((r) => !found.some((f) => f.heading.toLowerCase() === r.heading.trim().toLowerCase() && (f.aisle || !validAisle(r.aisle))));
        return [...keep, ...found.filter((f) => !keep.some((r) => r.heading.trim().toLowerCase() === f.heading.toLowerCase())).map((f) => row(f.heading, f.aisle))];
      });
    } catch (e) {
      setErr(`Couldn't read the photo: ${e.message || e}`);
    } finally {
      setReading(null);
      stopReading();
    }
  }

  const change = (id, patch) => setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id) => setRows((cur) => cur.filter((r) => r.id !== id));

  const live = rows.filter((r) => r.heading.trim());
  const counts = {};
  for (const r of live) if (validAisle(r.aisle)) counts[tidyAisle(r.aisle)] = (counts[tidyAisle(r.aisle)] || 0) + 1;
  // Worth a second look: no aisle, or a lone heading numbered past the other aisles (often a misread, e.g. 11 read as 14).
  const numbers = Object.keys(counts).filter((k) => k !== 'front').map(Number);
  const odd = (k) => {
    if (k === 'front' || counts[k] !== 1 || live.length < 20) return false;
    const others = numbers.filter((n) => n !== Number(k));
    return others.length > 0 && Number(k) > Math.max(...others) + 1;
  };
  const why = (r) => (!validAisle(r.aisle) ? 'Needs an aisle number' : odd(tidyAisle(r.aisle)) ? `Only heading in aisle ${tidyAisle(r.aisle)}. Check the number.` : '');
  const check = rows.filter((r) => why(r) || !r.heading.trim());
  const aisles = Object.keys(counts).sort(byAisle);
  const suggested = suggestNames(Object.fromEntries(live.filter((r) => validAisle(r.aisle)).map((r) => [r.heading.trim(), tidyAisle(r.aisle)])));

  async function save() {
    if (live.some((r) => !validAisle(r.aisle))) { setErr('Give every heading an aisle number (or "front"), or remove it.'); return; }
    setSaving(true);
    const items = Object.fromEntries(live.map((r) => [knownHeading(r.heading) || r.heading.trim(), tidyAisle(r.aisle)]));
    const keys = [...new Set(Object.values(items))];
    const named = Object.fromEntries(keys.map((k) => [k, (names[k] || '').trim() || suggested[k] || '']));
    try {
      await onSave(keys.length ? { items, names: named } : null);
      onClose();
    } catch {
      setSaving(false);
    }
  }

  const pct = reading ? Math.round((reading.progress || 0) * 100) : 0;
  const line = (r) => {
    const note = why(r);
    return (
      <li key={r.id} class={note ? 'guide-row flag' : 'guide-row'}>
        <div style="display:flex;gap:8px;align-items:center">
          <input class="field sm" style="flex:1;min-width:0" value={r.heading} placeholder="Heading, e.g. Pasta" aria-label="Heading" disabled={!canEdit}
            onInput={(e) => change(r.id, { heading: e.currentTarget.value })} />
          <input class="field sm" style="width:72px;text-align:center" value={r.aisle} placeholder="Aisle" aria-label={`Aisle for ${r.heading || 'this heading'}`}
            inputmode="text" autocapitalize="none" disabled={!canEdit} onChange={(e) => change(r.id, { aisle: tidyAisle(e.currentTarget.value) })} />
          {canEdit && <button class="icon-btn" aria-label={`Remove ${r.heading || 'this heading'}`} onClick={() => remove(r.id)}><Icon name="close" size={20} /></button>}
        </div>
        {note && <span class="cap" style="color:var(--beet);font-weight:600">{note}</span>}
      </li>
    );
  };

  return (
    <div class="scrim">
      <section class="sheet full" role="dialog" aria-label="Aisle guide" style="display:flex;flex-direction:column">
        <header class="row-head" style="gap:4px;padding:8px 12px 0">
          <button class="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
          <h2 class="title" style="font-size:20px;margin:0">Aisle guide</h2>
        </header>
        <div style="flex:1;overflow:auto;padding:8px 16px 24px;display:flex;flex-direction:column;gap:16px">
          <p class="cap" style="margin:0">
            {canEdit
              ? 'Take a photo of the aisle sign at your shop. This phone reads it (nothing is sent anywhere), then you check the list and fix anything it got wrong. The shopping list then sorts items by aisle.'
              : 'The aisles at your household\'s shop. Only the household owner can change them.'}
          </p>
          {canEdit && !reading && (
            <PickPhoto onFiles={scan} label={rows.length ? 'Scan another photo' : 'Scan the aisle sign'} class={rows.length ? 'btn outline block' : 'btn block'} title="Photo of the aisle sign" />
          )}
          {canEdit && !reading && !rows.length && <p class="cap" style="margin:0">Tip: stand square to the sign so it fills the photo. Two-sided or long signs: take one photo of each part.</p>}
          {reading && (
            <div style="display:flex;flex-direction:column;gap:12px">
              <p style="margin:0;font-weight:700">{reading.stage === 'setup' ? 'Getting ready…' : `Reading photo ${reading.page} of ${reading.pages}`}</p>
              <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}><span style={`width:${pct}%`} /></div>
              <p class="cap" style="margin:0">{reading.stage === 'setup' ? 'The first time only, the phone downloads its text reader (about 7 MB).' : 'Everything happens on this phone.'}</p>
            </div>
          )}
          {err && <p class="cap" role="alert" style="margin:0;color:var(--beet);font-weight:600">{err}</p>}

          {check.length > 0 && (
            <section>
              <h3 class="lbl">Check these ({check.length})</h3>
              <ul class="card guide">{check.map(line)}</ul>
            </section>
          )}
          {aisles.map((k) => {
            const list = live.filter((r) => tidyAisle(r.aisle) === k && !why(r));
            if (!list.length) return null;
            return (
              <section key={k}>
                <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
                  <h3 class="lbl" style="margin:0;white-space:nowrap">{title(k)}</h3>
                  <input class="field sm" style="flex:1;min-width:0" value={names[k] ?? ''} placeholder={suggested[k] || 'Short name'} aria-label={`Short name for ${title(k)}`}
                    disabled={!canEdit} onInput={(e) => setNames((n) => ({ ...n, [k]: e.currentTarget.value }))} />
                </div>
                <ul class="card guide">{list.sort((a, b) => a.heading.localeCompare(b.heading)).map(line)}</ul>
              </section>
            );
          })}
          {canEdit && (
            <div style="display:flex;gap:16px;flex-wrap:wrap">
              <button class="link" style="min-height:44px" onClick={() => setRows((cur) => [...cur, row('', '')])}><Icon name="plus" size={18} /> Add a heading</button>
              {rows.length > 0 && <button class="link" style="min-height:44px" onClick={() => setRows([])}>Clear all</button>}
            </div>
          )}
          {canEdit && rows.length === 0 && guide && <p class="cap" style="margin:0">Saving with nothing on the list turns aisle numbers off. Close to keep what you had.</p>}
        </div>
        <div class="footer-bar" style="display:flex;gap:8px;padding:12px 16px">
          <button class="btn outline" style={canEdit ? '' : 'flex:1'} onClick={onClose}>{canEdit ? 'Cancel' : 'Close'}</button>
          {canEdit && (rows.length > 0 || guide) && <button class="btn" style="flex:1" disabled={saving || !!reading} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>}
        </div>
      </section>
    </div>
  );
}
