# Testes E2E — Cadastro de alunos (`atividade/`)

Suíte Playwright + TypeScript da Atividade 2. Os testes abrem a interface em
`atividade/` no Chromium, preenchem RA e Nome, clicam em **Cadastrar aluno** e
verificam o que é apresentado ao usuário. API e banco são reais, sem mocks:

```text
Playwright → Chromium → atividade/ (Nginx) → API Express → PostgreSQL (banco exclusivo)
```

## Como executar

Requisitos: Node.js 24, Docker em execução (contêineres Linux), Docker Compose com
suporte a `up --wait` e a porta local `18081` livre.

Na **raiz do projeto**:

```powershell
npm ci
npx playwright install chromium
npm run test:atividade
```

Não é preciso subir a aplicação antes. O comando remove restos de execuções
anteriores, constrói e sobe banco, API e frontend da atividade com
`compose.atividade-e2e.yml`, aguarda os healthchecks, executa os testes, salva os
logs em `e2e-artifacts/atividade-compose.log` e derruba os contêineres (mesmo se
algum teste falhar). Resultado esperado: `17 passed`.

| Comando | Finalidade |
| --- | --- |
| `npm run test:atividade` | Sobe o ambiente, executa a suíte e encerra os contêineres. |
| `npm run test:atividade -- --headed` | Executa com o navegador visível. |
| `npm run test:atividade -- --grep "duplicado"` | Executa só os cenários que casam com o filtro. |
| `npm run test:atividade:list` | Lista os cenários sem iniciar o Docker. |
| `npm run test:atividade:typecheck` | Verifica os tipos dos testes e da configuração. |
| `npm run test:atividade:report` | Abre o relatório HTML da última execução. |

Se o processo for interrompido à força:

```powershell
docker compose -f compose.atividade-e2e.yml -p aula4-atividade-e2e down --remove-orphans
```

## Isolamento e dados

- Projeto Docker próprio (`aula4-atividade-e2e`), banco `atividade_e2e` em `tmpfs`,
  sem porta do PostgreSQL publicada e sem ler o `.env`. O banco da demonstração
  (`compose.yml`, volume `aula4_database_data`) nunca é tocado.
- Antes de **cada** teste, a fixture `page` de `support.ts` executa
  `TRUNCATE ... RESTART IDENTITY CASCADE` e reaplica `database/seed.sql`
  (3 alunos). Os cenários de lista vazia usam `test.use({ initialData: "empty" })`
  e começam sem nenhum aluno.
- Cada teste prepara os próprios dados e pode ser executado sozinho, em qualquer ordem.
- Um worker, sem paralelismo e sem novas tentativas automáticas.

## Cenários cobertos

| Cenário obrigatório | Teste | O que é verificado |
| --- | --- | --- |
| Listagem inicial | `listagem › exibe os alunos existentes…` | As 3 linhas do seed, com RA e nome, na ordem exibida. |
| Cadastro válido | `cadastro válido › cadastra, exibe sucesso…` | POST real retorna 201 com o aluno; mensagem "Aluno cadastrado com sucesso." |
| Atualização da lista | (mesmo teste) | Nova consulta GET após o POST; aluno na tabela; marcador em `window` comprova que a página não recarregou. |
| Limpeza do formulário | (mesmo teste) | RA e Nome vazios; foco volta ao RA. |
| Persistência | `mantém o aluno cadastrado após recarregar` | Após `reload()`, a tabela vinda do banco contém o aluno. |
| Campos obrigatórios | `campos obrigatórios: …` (3 casos) | RA vazio, Nome vazio e ambos: `valueMissing`, nenhum POST enviado, sem mensagem, tabela inalterada. |
| RA inválido | `RA inválido: …` (4 casos) | -5, 0, 1.5 e 2147483648: validação nativa (`rangeUnderflow`, `stepMismatch`, `rangeOverflow`), nenhum POST, tabela inalterada. |
| Nome inválido | `Nome inválido: …` (3 casos) | "Al", "   Al   " e só espaços: rejeitados; nos casos com espaços, a mensagem "Informe um nome com pelo menos 3 caracteres." |
| RA duplicado | `RA duplicado › rejeita o cadastro…` | API responde 409; mensagem de erro exibida; campos continuam preenchidos; tabela inalterada. |
| Lista vazia | `lista vazia › exibe "Nenhum aluno cadastrado."` | Mensagem exibida e nenhuma linha na tabela. |

Cenários complementares: valores-limite aceitos (RA 1 e 2147483647, nome com 100
caracteres, nome com espaços nas extremidades gravado sem eles), recuperação após
o erro de RA duplicado e remoção da mensagem de lista vazia após o primeiro cadastro.

## Decisões

- **Seletores:** `getByLabel("RA", { exact: true })`, `getByLabel("Nome", { exact: true })`,
  `getByRole("button", { name: "Cadastrar aluno" })`, `getByRole("region", { name: "Alunos cadastrados" })`
  e os `data-testid` da página (`form-message`, `list-message`, `student-row`).
  O `exact` é necessário porque "Alunos cadast**ra**dos" também contém "RA".
- **Sincronização:** `waitForResponse` para o POST e para o GET de atualização,
  `data-state="success"` e `aria-busy="false"` para o fim da carga da lista e asserções
  com repetição do Playwright. Não há `waitForTimeout`.
- **Validação local x API:** as regras de RA e Nome são barradas no navegador antes
  do envio, então esses testes registram as requisições e afirmam que nenhum
  `POST /api/students` saiu. O RA duplicado só pode ser detectado pela API, e o teste
  confere a resposta 409 e a mensagem mostrada na tela.

## Arquivos

| Arquivo | Responsabilidade |
| --- | --- |
| `e2e-atividade/cadastro-alunos.spec.ts` | Cenários. |
| `e2e-atividade/support.ts` | Fixture de restauração do banco, seletores e auxiliares. |
| `e2e-atividade/run.cjs` | Sobe o ambiente, executa, salva logs e encerra. |
| `e2e-atividade/tsconfig.json` | Verificação de tipos. |
| `playwright.atividade.config.ts` | `baseURL` `http://127.0.0.1:18081`, Chromium, relatórios. |
| `compose.atividade-e2e.yml` | Banco, API e frontend da atividade exclusivos dos testes. |

Relatório HTML em `playwright-report-atividade/`; capturas e traces de falhas em
`test-results/atividade/`.
