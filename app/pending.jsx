'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

// Resposta imediata a qualquer formulário: o botão clicado mostra "Salvando…" com spinner,
// fica bloqueado (evita clique duplo) e aparece uma barra no topo até a página voltar.
export default function Pending() {
  const path = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    document.documentElement.classList.remove('is-saving');
    document.querySelectorAll('[data-saving]').forEach((b) => { b.removeAttribute('data-saving'); b.disabled = false; });
  }, [path, params]);
  useEffect(() => {
    const onSubmit = (e) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      if ((form.getAttribute('method') || '').toLowerCase() === 'get') return;
      const btn = e.submitter || form.querySelector('button:not([type=button])');
      document.documentElement.classList.add('is-saving');
      if (btn) {
        btn.setAttribute('data-saving', '');
        // Desabilita só depois do envio começar, para o valor do botão seguir junto.
        setTimeout(() => { btn.disabled = true; }, 0);
      }
      // Segurança: se nada mudar (erro de rede), libera de novo.
      setTimeout(() => {
        document.documentElement.classList.remove('is-saving');
        if (btn) { btn.removeAttribute('data-saving'); btn.disabled = false; }
      }, 15000);
    };
    // Clique em link interno: barra no topo e item do menu já marcado, sem esperar o servidor.
    const onClick = (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target || a.hasAttribute('download')) return;
      // Menu de seleção (SDR/closer): fecha na hora, já que a troca agora acontece sem recarregar a página.
      const dd = a.closest('details[open]');
      if (dd) dd.removeAttribute('open');
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      document.documentElement.classList.add('is-saving');
      if (a.closest('.side-nav')) { a.closest('.side-nav').querySelectorAll('a.on').forEach((x) => x.classList.remove('on')); a.classList.add('on'); }
      setTimeout(() => document.documentElement.classList.remove('is-saving'), 15000);
    };
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('click', onClick, true);
    return () => { document.removeEventListener('submit', onSubmit, true); document.removeEventListener('click', onClick, true); };
  }, []);
  return <div className="save-bar" aria-hidden="true" />;
}
