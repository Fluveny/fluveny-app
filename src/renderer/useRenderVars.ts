import { useMemo } from 'react';

import { pronounOf, useCachedStudent, type StudentProfile } from '../auth/student';
import type { Pronoun, VisitorStore } from '../visitor/types';
import { useScopedStore } from '../visitor/scopedStore';
import { useVisitor } from '../visitor/useVisitor';
import type { RenderVars } from './render';

const PRONOUNS: readonly Pronoun[] = ['he', 'she', 'they'];

export type RenderContext = { vars: RenderVars; pronoun: Pronoun };

/** O pronome salvo, ou `they` quando falta ou não é um dos três. */
export function toPronoun(value: string | null | undefined): Pronoun {
  return (PRONOUNS as readonly (string | null | undefined)[]).includes(value) ? (value as Pronoun) : 'they';
}

/** `vars` e `pronoun` do renderizador a partir das Variáveis do Aluno. */
export function toRenderContext(variables: Readonly<Record<string, string>>): RenderContext {
  return { vars: variables, pronoun: toPronoun(variables.pronoun) };
}

/** O prefixo das Variáveis do avatar (`{avatar.<campo>}`, 3.2). */
export const AVATAR_PREFIX = 'avatar.';

/** Os campos do avatar, no formato estável do contrato (3.2). */
export const AVATAR_FIELDS = ['skinTone', 'height', 'hair', 'eyes'] as const;

/** O prefixo das Variáveis do Swipe (`{likes.<itemKey>}`, 3.4). */
export const LIKES_PREFIX = 'likes.';

/**
 * Com o Aluno da sessão (2.1), o nome, o país (2.9) e o pronome da conta vencem
 * os do aparelho: o pronome sempre (sem escolha, `they`), o nome e o país
 * quando a conta tem um. As `avatar.*` (3.2) e as `likes.*` (3.4) vêm só da
 * conta: as do aparelho são descartadas (podem ser de outro Visitante), como no
 * pré-preenchimento do Diálogo.
 */
export function withStudent(context: RenderContext, student: StudentProfile | null | undefined): RenderContext {
  if (!student) return context;
  const name = student.name?.trim();
  const country = student.country?.trim();
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(context.vars ?? {})) {
    if (!key.startsWith(AVATAR_PREFIX) && !key.startsWith(LIKES_PREFIX)) vars[key] = value;
  }
  if (name) vars.name = name;
  if (country) vars.country = country;
  for (const field of AVATAR_FIELDS) {
    const value = student.avatar?.[field]?.trim();
    if (value) vars[`${AVATAR_PREFIX}${field}`] = value;
  }
  for (const [item, preference] of Object.entries(student.likes ?? {})) {
    if (preference === 'like' || preference === 'dislike') vars[`${LIKES_PREFIX}${item}`] = preference;
  }
  return { vars, pronoun: pronounOf(student) };
}

/**
 * As Variáveis do Aluno (do `useVisitor()`, com o nome e o pronome da conta) para o renderizador.
 * Na prévia do Painel (4.4), só as da loja em memória dela: a conta de um Aluno no cache não entra.
 */
export function useRenderVars(store?: VisitorStore): RenderContext {
  const scoped = useScopedStore();
  const { variables } = useVisitor(store);
  const cached = useCachedStudent();
  const student = scoped && !store ? null : cached;
  return useMemo(() => withStudent(toRenderContext(variables), student), [variables, student]);
}
