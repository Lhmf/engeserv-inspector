/** Texto da confirmação para excluir uma inspeção. */
export function inspectionDeleteText(tag: string, status: string) {
  if (status === "APROVADA") {
    return `Excluir a inspeção APROVADA do equipamento ${tag}?\n\nO laudo, as fotos e as medições dela também serão apagados e a validade do vaso volta para a inspeção anterior. Esta ação não pode ser desfeita.`;
  }
  return `Excluir a inspeção do equipamento ${tag}?\n\nAs fotos, medições e o laudo dela (se houver) também serão apagados. Esta ação não pode ser desfeita.`;
}
