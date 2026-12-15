/**
 * A logo do cliente é armazenada como um documento do cliente (imagem),
 * identificada por este prefixo no nome original. Evita uma migração de
 * banco só para o campo de logo, reaproveitando o upload existente.
 */
export const CLIENT_LOGO_PREFIX = '[LOGO] ';

export function isClientLogoDocument(
  document: { originalName?: string | null; name?: string | null } | null | undefined,
) {
  const name = document?.originalName || document?.name || '';
  return name.startsWith(CLIENT_LOGO_PREFIX);
}
