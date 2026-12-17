// As áreas do Painel e quem as vê (4.2, UX-DR152). Conteúdo (8.2), Prévia e
// Indicadores de conteúdo são de toda a equipe; Indicadores de uso e Contas da
// equipe, só do Administrador. Conteúdo aparece só onde a API tem o editor
// ligado (homologação): a lista de rascunhos respondeu 200. A autorização de
// verdade é da API: aqui é só a navegação.
import type { StaffRole } from './staff';

export type PanelAreaKey = 'conteudo' | 'previa' | 'indicadores-de-conteudo' | 'indicadores-de-uso' | 'contas';

export type PanelArea = {
  key: PanelAreaKey;
  title: string;
  path: `/painel/${PanelAreaKey}`;
  roles: readonly StaffRole[];
  /** Só com o editor de conteúdo ligado na API (8.2). */
  needsDrafts?: boolean;
};

const EVERYONE: readonly StaffRole[] = ['CONTENT_CREATOR', 'ADMIN'];
const ADMIN_ONLY: readonly StaffRole[] = ['ADMIN'];

/** Na ordem da navegação lateral. */
export const PANEL_AREAS: readonly PanelArea[] = [
  { key: 'conteudo', title: 'Conteúdo', path: '/painel/conteudo', roles: EVERYONE, needsDrafts: true },
  { key: 'previa', title: 'Prévia', path: '/painel/previa', roles: EVERYONE },
  {
    key: 'indicadores-de-conteudo',
    title: 'Indicadores de conteúdo',
    path: '/painel/indicadores-de-conteudo',
    roles: EVERYONE,
  },
  { key: 'indicadores-de-uso', title: 'Indicadores de uso', path: '/painel/indicadores-de-uso', roles: ADMIN_ONLY },
  { key: 'contas', title: 'Contas da equipe', path: '/painel/contas', roles: ADMIN_ONLY },
];

/** O nome do papel na navegação. */
export const ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  ADMIN: 'Administrador',
  CONTENT_CREATOR: 'Criador de Conteúdo',
};

/** As áreas que o papel vê, na ordem da navegação; Conteúdo só com o editor ligado (`drafts`). */
export function areasFor(role: StaffRole, drafts = false): PanelArea[] {
  return PANEL_AREAS.filter((area) => area.roles.includes(role) && (drafts || !area.needsDrafts));
}

/** A área da chave. */
export function areaOf(key: PanelAreaKey): PanelArea {
  const area = PANEL_AREAS.find((entry) => entry.key === key);
  if (!area) throw new Error(`área desconhecida: ${key}`);
  return area;
}

/** Se o papel vê a área. */
export function canSee(role: StaffRole, key: PanelAreaKey): boolean {
  return areaOf(key).roles.includes(role);
}
