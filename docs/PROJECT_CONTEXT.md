# PROJECT CONTEXT

## Atualização de 2026-11-04
- Os comandos `npm run test:db:push` e `npm run test:db:seed` agora iniciam automaticamente um PostgreSQL embutido local quando `TEST_DATABASE_URL` aponta para `localhost`, sem exigir serviço externo.
- A jornada Playwright local foi executada com sucesso: smoke `4 passed`, F1c `2 passed`, F1d `5 passed` e matriz visual `7 passed`.
- O Portal mantém o isolamento por cliente: uploads feitos em um cliente são consultados pela sessão `portal_session` daquele mesmo cliente; documentos de outro cliente não são retornados.
- Preview publicada a partir do commit `582e06a06e5381b08d916140abe0a773f2e07797`; produção permanece sem alteração.

## Atualização de 2026-11-01
- O template HTML oficial agora seleciona perfil por tipo/descrição do equipamento, preservando a identidade EngeServ e evitando reutilizar o diagrama de pulverizador em vasos, bombas, caldeiras, tanques ou tubulações sem asset específico.
- A capa, a segunda página, o índice, seções e conclusão usam o perfil do equipamento; o documento informa o resultado técnico sem afirmar `APTO` quando a conclusão ainda está indeterminada.
- O PDF local demonstrativo foi revisado visualmente: 29 páginas físicas, cabeçalho iniciando na página 4 e paginação final consistente com o total gerado.
- O Portal agora trata o `409` de engenharia na própria tela de laudo, sem expor JSON bruto ao cliente; o usuário recebe a orientação de que o PDF definitivo depende da validação técnica.
- O plano de entrega dos próximos 15 dias está em `docs/DELIVERY_PLAN_15_DAYS.md`.

## Lote F3 em andamento
- Foram adicionadas validações de tipo, extensão e tamanho para fotos e documentos; endpoints de debug bcrypt e listagem administrativa foram removidos (`410`), e o seed administrativo aceita o código somente no cabeçalho `Authorization`.
- A matriz Playwright inclui capturas da tela interna e do Portal em tema claro, tema escuro e viewport `390x844`; os artefatos ficam em `docs/demo/f3/`.
- A bateria QA inclui uploads, rate limit do Portal e superfícies de segurança. A Preview continua protegida por SSO; não houve bypass nem alteração de produção.
- A Preview precisa manter banco de teste, `AUTH_SECRET` e os dados institucionais configurados antes da emissão definitiva. Fórmulas placeholder e critério regional continuam bloqueando a emissão definitiva por `409`.

Atualizado em 2026-10-30 para o lote F3 e o template oficial NR-13.

## Base atual
- Branch: `lote-c-correcao-tipos-build`
- Commit de implementação do template: `bf125a4` (mapa completo de medições NR-13)
- Lockfile de `@playwright/test` sincronizado; workflow continua usando Node 24.x, Prisma 5.19.1 e PostgreSQL temporário
- Preview anterior válida (sem mudanças funcionais de aplicação): https://engeserv-inspector-2ci8l04si-the-castilho.vercel.app
- Preview oficial: https://engeserv-inspector-c1z4caghz-the-castilho.vercel.app
- Target da implantação: `preview`
- Produção não foi modificada.
- O HTML oficial agora usa os assets da identidade EngeServ, capa, segunda página, índice, cabeçalho, rodapé, seções, anexos e 18 pontos PM-01 a PM-18 alinhados ao modelo de referência. O PDF demonstrativo local gerado pelo mesmo HTML possui 29 páginas.

## O que foi concluído
- Correção dos erros de TypeScript/build.
- Barreira de emissão de PDF intacta e testada (26 testes passando).
- Testes de segurança/autenticação do Portal do Cliente passando (24 testes).
- Build Next.js concluído com sucesso.
- Branch publicada no remoto e Preview Vercel implantada.
- Commit da Preview confirmado pela metadata Vercel: `0c88e9f95ab366ab1e75d2663b4b3c4796887edf`.

## O que ainda precisa validação funcional
- Jornada completa autenticada por perfil.
- Cadastro e seleção de cliente/equipamento em ambiente com dados demonstrativos.
- Cálculo real, geração e emissão protegida de PDF.
- Exportação Word, onde compatível.

## Bloqueio concreto
- Lote F2 (2026-10-28): commits `45845e8afd093f9c92c86fbb02a9900748a5ed0e` e `e2a49f6040da1fdf08486cdfac95366cd03f4841` publicados em `lote-c-correcao-tipos-build`.
- Preview: `https://engeserv-inspector-git-lote-c-correcao-tipos-build-the-castilho.vercel.app`; deploy READY e protegido por SSO da Vercel. Produção não foi modificada.
- Portal: limite por IP/conta, bloqueio temporário, mensagem genérica, normalização de recomendações e validação das 9 leituras reais.
- HTML oficial, PDF, seed/admin e debug respeitam autenticação e a barreira de emissão; pipeline não expõe exceções internas.
- Evidências: TypeScript passou; build passou; QA `53 passed, 1 skipped`; smoke `4 passed`; F1c `2 passed`; F1d `4 passed` após atualizar o contrato de HTML bloqueado.
- Preview possui `POSTGRES_URL`, `PRISMA_DATABASE_URL` e `AUTH_SECRET`; `REPORT_COMPANY_NAME` e `REPORT_COMPANY_CNPJ` estão ausentes e precisam ser cadastradas antes da emissão definitiva.
- Pendências: credencial Portal ainda é nome + prefixo CNPJ; rate limit em memória; fórmulas aguardam Edison; a comparação visual final com o DOCX ainda depende da validação do usuário.
- O modelo DOCX de referência continua fora do Git por ser um arquivo local do usuário; os assets extraídos do modelo estão versionados em `public/report-template/`.
- URLs locais de fotos indisponíveis não são mais renderizadas como imagens quebradas no HTML/PDF; o laudo mostra o estado de anexo ausente.
- Publicação de laudo agora também é bloqueada com `409` quando engenharia ou critérios regionais não estão validados.
- Não foram executados testes de navegador/fluxo autenticado nesta etapa. O próximo passo é validar end-to-end com credenciais autorizadas e dados claramente identificados como demonstração, sem promoção para produção.
