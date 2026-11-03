# Plano de entrega em 15 dias

## Objetivo

Entregar uma Preview estável para o fluxo interno de inspeção e para o Portal do Cliente, com PDF NR-13 baseado na identidade visual oficial da EngeServ. Produção permanece bloqueada até o aceite final.

## Dias 1 a 3 — PDF e dados do equipamento

- Comparar capa, segunda página, índice, cabeçalho, rodapé, medições e anexos com o modelo oficial.
- Separar texto padrão, campos variáveis e perfil visual do equipamento.
- Validar os 18 pontos PM-01 a PM-18, inclusive pontos adotados com asterisco e nota obrigatória.
- Confirmar ART, ficha técnica e dados institucionais antes da emissão.

## Dias 4 a 6 — Jornada interna

- Provar Cliente → Equipamento → Inspeção de campo → Medições → Envio → Laudo → Prévia → PDF.
- Cobrir Master, Gestor e Funcionário conforme suas permissões.
- Tornar cada bloqueio resolutivo: indicar o campo ausente, a ação necessária e o responsável.

## Dias 7 a 9 — Portal do Cliente

- Finalizar login, dashboard, equipamentos, laudos, documentos e download.
- Validar isolamento Cliente A × Cliente B.
- Testar tema claro, tema escuro, celular de 390x844 e desktop.
- Exibir mensagem compreensível quando o PDF definitivo ainda estiver bloqueado.

## Dias 10 a 12 — Qualidade e segurança

- Rodar TypeScript, build, QA unitário e Playwright.
- Revisar autorização das rotas de HTML/PDF, uploads, seed/admin e debug.
- Corrigir falhas reais sem relaxar testes nem a barreira de engenharia.

## Dias 13 e 14 — Aceite visual e Preview

- Gerar PDF demonstrativo com dados de teste identificados.
- Comparar página a página com o modelo e registrar diferenças restantes.
- Publicar somente na branch de Preview e confirmar SHA, banco e variáveis sem expor segredos.

## Dia 15 — Entrega

- Executar checklist final com uma inspeção real de teste.
- Registrar o que está liberado, o que depende do responsável técnico e o que permanece proibido em produção.
- Solicitar o aceite final antes de qualquer promoção.

## Critério de pronto

O lote só é considerado pronto quando a jornada termina sem erro, o PDF abre no Portal e no sistema interno, o isolamento de clientes passa, e qualquer bloqueio remanescente aparece com causa e próxima ação explícitas.
