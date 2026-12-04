import { useEffect } from 'react';

/**
 * Troca o `lang` do documento enquanto a página está montada e devolve o
 * anterior ao sair: as páginas da equipe ("Definir senha", 4.1, e o Painel,
 * 4.2) são em pt-BR; o resto do App é em inglês. Sem `document` (nativo), nada.
 */
export function useDocumentLang(lang: string) {
  useEffect(() => {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = lang;
    return () => {
      root.lang = previous;
    };
  }, [lang]);
}
