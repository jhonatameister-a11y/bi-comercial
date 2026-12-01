'use client';

// Abre/fecha a barra lateral. No computador a escolha fica salva; no celular ela abre por cima e fecha ao navegar.
const mobile = () => window.matchMedia('(max-width: 900px)').matches;

function set(open) {
  document.documentElement.dataset.side = open ? 'open' : 'closed';
  if (!mobile()) try { localStorage.setItem('bi-side', open ? 'open' : 'closed'); } catch {}
}

export function SideToggle({ className = '', label = 'Abrir/fechar menu' }) {
  return (
    <button type="button" className={`side-toggle ${className}`} aria-label={label} title={label}
      onClick={() => set(document.documentElement.dataset.side !== 'open')}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
    </button>
  );
}

export function SideScrim() {
  return <div className="side-scrim" onClick={() => set(false)} />;
}

// Fecha o menu no celular ao clicar num link.
export function SideNav({ children }) {
  return <nav className="side-nav" onClick={(e) => { if (e.target.closest('a') && mobile()) set(false); }}>{children}</nav>;
}
