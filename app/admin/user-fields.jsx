'use client';

import { useEffect, useRef, useState } from 'react';

// Lista suspensa com várias opções marcáveis; as escolhidas aparecem como etiquetas.
export function MultiSelect({ name, options, defaultValue = [], placeholder = 'Selecionar…' }) {
  const [sel, setSel] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const toggle = (v) => setSel((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]));
  return (
    <div className={`msel${open ? ' open' : ''}`} ref={ref}>
      {sel.map((v) => <input key={v} type="hidden" name={name} value={v} />)}
      <button type="button" className="msel-box" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {sel.length ? sel.map((v) => (
          <span key={v} className="chip">{options.find(([k]) => k === v)?.[1] || v}
            <i role="button" aria-label="Remover" onClick={(e) => { e.stopPropagation(); toggle(v); }}>×</i>
          </span>
        )) : <span className="msel-ph">{placeholder}</span>}
        <svg className="msel-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="msel-list" role="listbox" aria-multiselectable="true">
          {options.map(([k, l]) => (
            <button type="button" key={k} role="option" aria-selected={sel.includes(k)} className={sel.includes(k) ? 'on' : ''} onClick={() => toggle(k)}>
              <span className="msel-tick">{sel.includes(k) ? '✓' : ''}</span>{l}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Foto: guarda em alta (até 1200px, JPEG 92%) e deixa arrastar/zoom para enquadrar.
// O enquadramento vai em "photo_pos" como "x y zoom" (x/y em %).
export function PhotoPicker({ defaultValue, defaultPos, initials }) {
  const [src, setSrc] = useState(defaultValue || '');
  const p0 = String(defaultPos || '50 50 1').split(' ').map(Number);
  const [pos, setPos] = useState({ x: p0[0] ?? 50, y: p0[1] ?? 50, z: p0[2] || 1 });
  const [edit, setEdit] = useState(false);
  const input = useRef(null);
  const box = useRef(null);
  const drag = useRef(null);
  const pick = (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const img = new Image();
    img.onload = () => {
      const M = 1200, k = Math.min(1, M / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      setSrc(c.toDataURL('image/jpeg', 0.92));
      setPos({ x: 50, y: 30, z: 1 });
      setEdit(true);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  };
  const clamp = (v) => Math.max(0, Math.min(100, v));
  const down = (e) => { if (!edit) return; e.preventDefault(); drag.current = { sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    const d = drag.current; if (!d || !box.current) return;
    const r = box.current.getBoundingClientRect();
    // Arrastar a foto para a direita mostra mais do lado esquerdo (posição diminui).
    setPos((p) => ({ ...p, x: clamp(d.x - ((e.clientX - d.sx) / r.width) * 100 / p.z), y: clamp(d.y - ((e.clientY - d.sy) / r.height) * 100 / p.z) }));
  };
  const up = () => { drag.current = null; };
  const style = { objectPosition: `${pos.x}% ${pos.y}%`, transform: `scale(${pos.z})`, transformOrigin: `${pos.x}% ${pos.y}%` };
  return (
    <div className="photo">
      <input type="hidden" name="photo" value={src} />
      <input type="hidden" name="photo_pos" value={`${pos.x.toFixed(1)} ${pos.y.toFixed(1)} ${pos.z.toFixed(2)}`} />
      <div ref={box} className={`photo-box${edit ? ' editing' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={() => !src && input.current?.click()} role={src ? undefined : 'button'} aria-label={src ? undefined : 'Escolher foto'}>
        {src ? <img src={src} alt="" style={style} draggable={false} /> : <span className="photo-ini">{initials || '+'}</span>}
        {!src && <span className="photo-cta">Adicionar foto</span>}
        {edit && <span className="photo-hint">Arraste para enquadrar</span>}
      </div>
      {src && edit && (
        <label className="photo-zoom">Zoom
          <input type="range" min="1" max="3" step="0.01" value={pos.z} onChange={(e) => setPos((p) => ({ ...p, z: Number(e.target.value) }))} />
        </label>
      )}
      {src && (
        <div className="photo-actions">
          <button type="button" className="link" onClick={() => setEdit((v) => !v)}>{edit ? 'Pronto' : 'Reposicionar'}</button>
          <button type="button" className="link" onClick={() => input.current?.click()}>Trocar foto</button>
          <button type="button" className="link" onClick={() => { setSrc(''); setEdit(false); }}>Remover</button>
        </div>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

// Campo de dinheiro: mostra "R$ 300.000,00"; ao clicar vira número simples para editar.
const fmtBRL = (n) => (n === '' || n == null || isNaN(n) ? '' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const parseBRL = (s) => {
  const t = String(s || '').replace(/[^\d,.-]/g, '');
  if (!t) return '';
  const n = t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return isFinite(n) ? n : '';
};
export function MoneyInput({ name, defaultValue, placeholder = '—' }) {
  const [v, setV] = useState(fmtBRL(defaultValue === '' ? '' : defaultValue));
  return (
    <input name={name} inputMode="decimal" value={v} placeholder={placeholder}
      onFocus={() => { const n = parseBRL(v); setV(n === '' ? '' : String(n).replace('.', ',')); }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => setV(fmtBRL(parseBRL(v)))} />
  );
}
