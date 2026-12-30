import { useEffect, useState } from 'react';
import { Eye, Download } from 'lucide-react';
import { readMeta, scrub } from '../lib/exif';
import { addLedger } from '../lib/ledger';
import { DropZone, Frame, Disclosure, Stamp, Tag, Redact, FieldRow, loadImage, downloadBlob, useTitle } from '../components/ui';

const GROUPS = [
  ['Location', ['Latitude', 'Longitude', 'GPS Info'], 'Anyone with the file can see where it was taken.'],
  ['Device', ['Camera Make', 'Camera Model'], 'Links your photos to each other, and to you.'],
  ['Time', ['Date Taken'], 'Reveals routines: when you’re home, when you’re away.'],
  ['Software', ['Software'], 'Minor on its own. Helps fingerprint the device.'],
  ['Other', ['Author', 'Copyright', 'Caption', 'Serial Number', 'Other Details'], 'Can include a name, a serial number or a caption.'],
];

function humanDate(v) {
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(v || '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(d.getTime())) return null;
  const h = d.getHours();
  const part = h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  return `Taken on a ${d.toLocaleDateString('en-GB', { weekday: 'long' })} ${part}, ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`;
}

const scrubName = (name) => `scrubbed_${name}`;

async function scrubOne(file) {
  if (!Object.keys(await readMeta(file)).length) return { clean: true };
  return { blob: await scrub(file) };
}

function Report({ meta, revealed, setRevealed, scrubbed }) {
  const groups = GROUPS.map(([name, keys, why]) => [name, keys.filter((k) => meta[k] != null), why]).filter(([, keys]) => keys.length);
  return (
    <div style={{ display: 'grid' }}>
      {groups.map(([name, keys, why], gi) => (
        <div className="report-group" key={name}>
          <div className="report-head">
            <Tag tone={name === 'Location' ? 'signal' : undefined}>Field 0{gi + 1} · {name}</Tag>
            {name === 'Location' && !revealed && !scrubbed && (
              <button type="button" className="btn outline sm" onClick={() => setRevealed(true)}><Eye size={14} /> Reveal location</button>
            )}
          </div>
          {keys.map((k) => (
            <FieldRow key={k} k={k} struck={scrubbed}
              v={name === 'Location' && !scrubbed ? <Redact revealed={revealed}>{String(meta[k])}</Redact> : String(meta[k])} />
          ))}
          {name === 'Time' && humanDate(meta['Date Taken']) && <p className="h3" style={{ fontStyle: 'italic', margin: 0 }}>{humanDate(meta['Date Taken'])}</p>}
          {name === 'Location' && revealed && meta.Latitude && !scrubbed && (
            <a className="link" style={{ justifySelf: 'start' }} href={`https://www.openstreetmap.org/?mlat=${meta.Latitude}&mlon=${meta.Longitude}#map=16/${meta.Latitude}/${meta.Longitude}`} target="_blank" rel="noopener noreferrer"
              title="Opens a third-party site and shares these coordinates with it">Open in maps ↗ (shares coordinates)</a>
          )}
          <p className="why">{scrubbed ? 'Removed from your copy.' : why}</p>
        </div>
      ))}
    </div>
  );
}

function Single({ img, reset }) {
  const [meta, setMeta] = useState(null);
  const [state, setState] = useState('idle'); // idle | reading | read | scrubbing | done
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const read = async () => {
    setState('reading'); setError('');
    try {
      const data = await readMeta(img.file);
      setMeta(data); setState('read');
      addLedger(`Inspected ${img.file.name} · ${Object.keys(data).length ? 'exposed' : 'clean'}`);
    } catch (e) { setError(e.message || 'Could not read this file.'); setState('idle'); }
  };
  const scrub = async () => {
    setState('scrubbing'); setError('');
    try {
      const r = await scrubOne(img.file);
      if (r.clean) { setMeta({}); setState('read'); return; }
      const url = URL.createObjectURL(r.blob);
      setResult(url); setState('done');
      downloadBlob(url, scrubName(img.file.name));
      addLedger(`Scrubbed ${img.file.name}`);
    } catch (e) { setError(e.message || 'Could not scrub this file.'); setState('read'); }
  };

  // Read the metadata as soon as a photo is loaded.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { read(); }, []);
  const count = meta ? GROUPS.filter(([, keys]) => keys.some((k) => meta[k] != null)).length : 0;
  const clean = meta && Object.keys(meta).length === 0;

  return (
    <div className="tool-grid">
      <div className="tool-form">
        <Frame img={img} onRemove={reset} />
        <Disclosure mode="device">Processed on your device · this photo is never uploaded</Disclosure>
        {error && <p className="err" role="alert">{error} <button type="button" className="link" onClick={meta ? scrub : read}>Retry</button></p>}
        <div className="actions">
          {meta && !clean && state !== 'done' && (
            <button type="button" className="btn lg" onClick={scrub} disabled={state === 'scrubbing'}>
              {state === 'scrubbing' ? <span className="spinner" /> : <Download size={18} />}Scrub all &amp; download
            </button>
          )}
          {state === 'done' && <button type="button" className="btn lg" onClick={() => downloadBlob(result, scrubName(img.file.name))}><Download size={18} />Download again</button>}
          <button type="button" className="btn ghost" onClick={reset}>Start over</button>
        </div>
      </div>
      <div className="sheet offset sheet-enter" aria-live="polite">
        {!meta ? (
          <div style={{ display: 'grid', gap: 14 }}>
            <span className="label">Reading the file…</span>
            {[80, 60, 90, 50, 70].map((w, i) => <span key={i} className="bar-skel" style={{ width: `${w}%` }} />)}
          </div>
        ) : clean ? (
          <div style={{ display: 'grid', gap: 16, justifyItems: 'start' }}>
            <Stamp tone="safe" size="lg">Nothing to hide</Stamp>
            <h2 className="h2">This photo carries no location, device or time data.</h2>
            <p className="muted">Safe to share as it is.</p>
          </div>
        ) : (
          <>
            <div className="report-head" style={{ alignItems: 'start', marginBottom: 8 }}>
              <div>
                <span className="label">Exposure report · frame 01A</span>
                <h2 className="h2" style={{ marginTop: 4 }}>{state === 'done' ? 'Scrubbed. Before and after.' : `${count} kind${count === 1 ? '' : 's'} of detail found.`}</h2>
              </div>
              {state === 'done' ? <Stamp tone="safe">Scrubbed</Stamp> : <Stamp tone={meta.Latitude ? 'signal' : undefined}>{meta.Latitude ? 'Exposed' : 'Some details'}</Stamp>}
            </div>
            <Report meta={meta} revealed={revealed} setRevealed={setRevealed} scrubbed={state === 'done'} />
          </>
        )}
      </div>
    </div>
  );
}

function Batch({ imgs, reset }) {
  const [status, setStatus] = useState({}); // name -> pending|clean|done|error
  const [zipUrl, setZipUrl] = useState(null);
  const [running, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    let n = 0;
    for (const img of imgs) {
      setStatus((s) => ({ ...s, [img.file.name]: 'pending' }));
      try {
        const r = await scrubOne(img.file);
        if (r.clean) { zip.file(img.file.name, img.file); setStatus((s) => ({ ...s, [img.file.name]: 'clean' })); }
        else { zip.file(scrubName(img.file.name), r.blob); n += 1; setStatus((s) => ({ ...s, [img.file.name]: 'done' })); }
      } catch { setStatus((s) => ({ ...s, [img.file.name]: 'error' })); }
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    setZipUrl(url); setRunning(false);
    downloadBlob(url, 'scrubbed-photos.zip');
    addLedger(`Scrubbed ${n} of ${imgs.length} photos (batch)`);
  };
  const chip = { pending: ['Working…'], clean: ['Already clean', 'safe'], done: ['Scrubbed', 'safe'], error: ['Failed', 'danger'] };
  return (
    <div className="tool-form">
      <div className="contact">
        {imgs.map((img, i) => (
          <Frame key={img.url} img={img} n={`${String(i + 1).padStart(2, '0')}A`}>
            {status[img.file.name] && <div style={{ paddingTop: 8 }}><span className={`tag ${chip[status[img.file.name]][1] || ''}`} style={{ color: '#ECE7DA' }}>{chip[status[img.file.name]][0]}</span></div>}
          </Frame>
        ))}
      </div>
      <Disclosure mode="device">Processed on your device, one at a time · nothing is uploaded</Disclosure>
      <div className="actions">
        {zipUrl
          ? <><Stamp tone="safe">Scrubbed</Stamp><button type="button" className="btn lg" onClick={() => downloadBlob(zipUrl, 'scrubbed-photos.zip')}><Download size={18} />Download .zip</button></>
          : <button type="button" className="btn lg" onClick={run} disabled={running}>{running ? <span className="spinner" /> : <Download size={18} />}Scrub all {imgs.length} &amp; download .zip</button>}
        <button type="button" className="btn ghost" onClick={reset}>Start over</button>
      </div>
    </div>
  );
}

export default function Inspect() {
  useTitle('Inspect & Scrub');
  const [imgs, setImgs] = useState([]);
  const [error, setError] = useState('');
  const onFiles = async (files) => {
    setError('');
    const ok = [];
    for (const f of files.slice(0, 20)) {
      try { ok.push(await loadImage(f)); } catch (e) { setError(e.message.split('|')[1]); }
    }
    if (files.length > 20) setError('Only the first 20 photos were loaded.');
    setImgs(ok);
  };
  const reset = () => { imgs.forEach((i) => URL.revokeObjectURL(i.url)); setImgs([]); setError(''); };
  return (
    <>
      <div className="page-head">
        <div className="tags"><Tag>Exif metadata</Tag>{imgs.length === 1 && <Tag>Frame 01A · {imgs[0].file.name}</Tag>}{imgs.length > 1 && <Tag>Contact sheet · {imgs.length} frames</Tag>}</div>
        <h1 className="display-l">What does this photo give away?</h1>
        <p className="body-l">Here’s everything someone could read from the file. Location stays hidden until you choose to look.</p>
      </div>
      {imgs.length === 0 && <DropZone onFiles={onFiles} multiple error={error} />}
      {imgs.length === 1 && <Single key={imgs[0].url} img={imgs[0]} reset={reset} />}
      {imgs.length > 1 && <Batch imgs={imgs} reset={reset} />}
    </>
  );
}
