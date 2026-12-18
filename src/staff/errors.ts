// Texto pt-BR dos erros do Painel e das páginas da equipe, por `code` (4.2).
// O catálogo do App (`messageFor`) é em inglês, do Aluno; o Painel tem o seu.
// Nunca o `detail` da API.
// [ASSUMPTION: copy] Os textos sem frase fixa na revisão de UX (UX-DR151) são propostos na 4.1 e na 4.2.
import { NETWORK_ERROR } from '../api/errors';

export const PANEL_ERRORS: Readonly<Record<string, string>> = {
  INVALID_CREDENTIALS: 'E-mail ou senha incorretos.',
  ACCOUNT_DEACTIVATED: 'Sua conta foi desativada.',
  LOGIN_THROTTLED: 'Muitas tentativas. Espere um pouco e tente de novo.',
  [NETWORK_ERROR]: 'Sem conexão. Confira a internet e tente de novo.',
  TOO_MANY_REQUESTS: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
  VALIDATION_FAILED: 'Confira o que você digitou e tente de novo.',
  // Contas da equipe (4.3, UX-DR156).
  EMAIL_TAKEN: 'Já existe uma conta com este e-mail.',
  LAST_ACTIVE_ADMIN: 'Não é possível desativar o último Administrador ativo.',
  SELF_DEACTIVATION: 'Você não pode desativar a própria conta.',
  // [ASSUMPTION: copy] A conta mudou por fora (desativada, reativada ou inexistente): a lista é relida.
  NOT_FOUND: 'Esta conta mudou enquanto você olhava. A lista foi atualizada.',
  ACCESS_DENIED: 'Só o Administrador pode fazer isso.',
  // Prévia (4.4, UX-DR153): a Versão não existe ou não é visível neste ambiente.
  UNIT_VERSION_NOT_FOUND: 'Versão não encontrada.',
  // Conteúdo (8.2): o rascunho do editor.
  DRAFT_CONFLICT: 'Outra pessoa mudou esta Unidade enquanto você editava.',
  UNIT_ORDER_TAKEN: 'Outra Unidade já está nesta posição.',
  STAGE_ORDER_MISMATCH: 'Os Estágios mudaram enquanto você reordenava. A Unidade foi atualizada.',
  STAGE_NOT_FOUND: 'Este Estágio não existe mais. A Unidade foi atualizada.',
  DRAFT_NOT_FOUND: 'Esta Unidade não tem rascunho.',
  DRAFTS_DISABLED: 'O editor de conteúdo não está ligado neste ambiente.',
  // Conteúdo (8.3): as Atividades do rascunho.
  UNSUPPORTED_ACTIVITY_TYPE: 'Este Tipo de Atividade não pode ser criado neste ambiente.',
  ACTIVITY_ORDER_MISMATCH: 'As Atividades mudaram enquanto você reordenava. A Unidade foi atualizada.',
  ACTIVITY_NOT_FOUND: 'Esta Atividade não existe mais. A Unidade foi atualizada.',
  // Conteúdo (8.4): o formulário da Atividade. [ASSUMPTION: copy]
  ACTIVITY_KEY_MISMATCH: 'A chave da Atividade não pode mudar. Recarregue a página e tente de novo.',
  ACTIVITY_TYPE_CHANGED: 'O Tipo da Atividade não pode mudar. Recarregue a página e tente de novo.',
  INVALID_ID: 'Esta chave não está no formato esperado.',
  // Conteúdo (8.6): o envio de imagem do rascunho. [ASSUMPTION: copy]
  MEDIA_TYPE_UNSUPPORTED: 'Envie PNG ou JPEG.',
  MEDIA_TOO_LARGE: 'A imagem passa de 1 MB.',
  MEDIA_DIMENSIONS: 'Lados entre 64 e 2048 pixels.',
  MEDIA_STORAGE_DISABLED: 'O envio de imagens ainda não está ligado neste ambiente.',
  MEDIA_STORAGE_UNAVAILABLE: 'O armazenamento de imagens não respondeu. Tente de novo.',
  // Versões (8.9): gerar, aprovar e publicar. [ASSUMPTION: copy]
  DRAFT_HAS_PROBLEMS: 'O rascunho tem pendências. Corrija antes de gerar a versão.',
  CONTENT_APPROVER_REQUIRED: 'Só um Aprovador de conteúdo aprova e publica. Sua conta não tem essa marca agora.',
  VERSION_NOT_APPROVED: 'Esta versão ainda não foi aprovada. Aprove antes de publicar.',
  INVALID_CONTENT: 'O conteúdo desta versão não passa na validação da publicação. Gere uma versão nova do rascunho.',
  UNIT_KEY_MISMATCH: 'Esta versão não é desta Unidade. Gere uma versão nova do rascunho.',
};

/**
 * O `422 UNSUPPORTED_ACTIVITY_TYPE` ao publicar uma versão (8.9): a versão usa um Tipo ou uma imagem
 * que a versão mínima do App ainda não mostra. O texto do catálogo é o da criação de Atividade (8.3).
 * [ASSUMPTION: copy]
 */
export const PUBLISH_UNSUPPORTED_TYPE =
  'Esta versão usa um Tipo de Atividade ou uma imagem que a versão mínima do App ainda não mostra. Publique depois que o App mínimo subir, ou gere uma versão sem eles.';

/**
 * O `422 INVALID_CONTENT` ao publicar (8.9): a versão passou na geração, mas não passa mais na
 * validação da publicação (a versão mínima do App ou o schema subiram). [ASSUMPTION: copy]
 */
export const PUBLISH_INVALID_CONTENT =
  'O conteúdo desta versão não passa mais na validação: a versão mínima do App ou o schema subiram desde que ela foi gerada. Gere uma versão nova do rascunho.';

export const PANEL_GENERIC_ERROR = 'Algo deu errado do nosso lado. Tente de novo em instantes.';

/** O texto pt-BR do erro; o genérico para `code` desconhecido. */
export function panelErrorFor(code: string): string {
  return PANEL_ERRORS[code] ?? PANEL_GENERIC_ERROR;
}
