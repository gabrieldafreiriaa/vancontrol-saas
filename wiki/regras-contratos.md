# VanControl — Regras de contratos

Regras de negócio dos contratos (Sprints 21 e 21.1) e a regra de escolha do
contrato de cada competência, que é **requisito obrigatório da Sprint 22
(Mensalidades)**.

Módulo: `server/src/modules/contratos/`
Utilitários de data: `server/src/utils/datas.js`

---

## 1. Regras já implementadas (Sprints 21 e 21.1)

### Convenções

- Datas de entrada no formato `AAAA-MM-DD` (`z.iso.date()`). Datas impossíveis
  (`2027-02-30`), `null` e data com hora são recusadas com 400.
- "Hoje" é sempre a data no fuso `America/Sao_Paulo` (`dataDeHoje()`).
- Competência (`mesReferencia`) no formato `AAAA-MM` (`mesReferenciaAtual()`).
- `diaVencimento` aceita de 1 a 31. Se o mês não tiver o dia, o vencimento é o
  último dia do mês (`calcularDataVencimento(mes, dia)`).
- Os bodies das operações financeiras de contrato são estritos: campo
  desconhecido gera 400 com "Campo(s) não permitido(s): ...".
- Toda consulta filtra por `organizacaoId`. Um recurso de outra organização
  responde 404.

### Status

| Status      | Significado                                                       |
|-------------|-------------------------------------------------------------------|
| `ATIVO`     | Contrato vigente. No máximo um por aluno.                         |
| `ENCERRADO` | Contrato que vigorou e terminou. Tem `dataFim`.                   |
| `CANCELADO` | Contrato que nunca chegou a vigorar. `dataFim` fica `null`.       |

### Operações

| Rota | Regra |
|------|-------|
| `GET /contratos/aluno/:alunoId` | Histórico completo, do mais recente para o mais antigo. |
| `GET /contratos/ativo/:alunoId` | Contrato `ATIVO` do aluno, ou 404. |
| `POST /contratos/:alunoId` | Cria um contrato para um aluno `ATIVO` sem contrato ativo (senão 409). A data não pode ser futura e precisa ser **posterior** à `dataFim` do último contrato `ENCERRADO`. |
| `POST /contratos/:alunoId/reajustar` | Encerra o contrato atual com `dataFim` no dia anterior ao novo início e cria um novo contrato `ATIVO`, numa única transaction. A data não pode ser futura e precisa ser posterior ao início do contrato atual. O valor antigo nunca é sobrescrito. |
| `PATCH /contratos/:id/corrigir` | Correção de digitação **no mesmo dia** (ver abaixo). Não cria histórico. |
| `PATCH /contratos/:id/encerrar` | Contrato que já começou vira `ENCERRADO` com `dataFim` igual a hoje. Contrato que ainda não começou vira `CANCELADO`, sem `dataFim`. |

O cadastro de aluno (`POST /alunos`) cria o contrato inicial junto e não aceita
`dataInicio` futura.

### Correção no mesmo dia (`PATCH /contratos/:id/corrigir`)

Altera `valorMensal` e/ou `diaVencimento` do **próprio** contrato, sem encerrar
nem criar outro, quando:

1. o contrato pertence à organização e está `ATIVO`;
2. a `dataInicio` é hoje. Se o contrato começou antes, responde 400 e o caminho é
   o reajuste;
3. todas as mensalidades ligadas ao contrato estão "intocadas": são do mês
   atual, não estão `CANCELADAS`, têm `statusManual = false`, têm
   `valorPago = 0` e não têm nenhum pagamento registrado. Caso contrário,
   responde 409.

Mensalidades intocadas são corrigidas na mesma transaction (`valorCobrado` e,
se o dia mudar, `dataVencimento`). O status da mensalidade **não** é
recalculado aqui; isso cabe à função central de status da Sprint 22.

Um contrato criado hoje por reajuste também pode ser corrigido hoje.

---

## 2. Escolha do contrato de uma competência (requisito da Sprint 22)

O banco permite **uma mensalidade por aluno por competência**
(`@@unique([alunoId, mesReferencia])`). Esta regra define qual contrato
determina essa mensalidade. O resultado depende só do histórico de contratos,
e não da ordem em que as requisições aconteceram.

### Mensalidade já existente

Se a mensalidade da competência já existe, ela é **preservada**: o
`valorCobrado` e o `contratoId` não são reescritos por reajustes posteriores. A
única exceção é a correção no mesmo dia descrita acima.

### Mensalidade ainda não gerada

Para a competência `AAAA-MM`, com `primeiroDia` = dia 1 e `ultimoDia` = último
dia do mês:

1. **Contratos `CANCELADO` nunca participam.**
2. Procurar o contrato vigente no **primeiro dia do mês**, **pelas datas**:

   ```txt
   dataInicio <= primeiroDia
   E (dataFim é null OU dataFim >= primeiroDia)
   ```

   Não usar `status = ATIVO` para isso: um contrato `ENCERRADO` hoje pode ter
   sido o contrato válido naquele mês.
3. Se existir um contrato vigente no dia 1, ele define o `valorCobrado` e o
   `contratoId` da **competência inteira** (no MVP não há proporcionalidade).
4. Se não existir, usar o **primeiro contrato que começou dentro do mês**
   (`primeiroDia < dataInicio <= ultimoDia`, o de menor `dataInicio`) para a
   competência inteira.
5. Se nenhum contrato vigorou no mês, **não gerar** a mensalidade.

### Exemplos

| Situação | Competência | Resultado |
|----------|-------------|-----------|
| A: R$450 até 17/12, B: R$500 desde 18/12 | Dezembro | A, R$450 (vigente no dia 1) |
| Mesmo caso | Janeiro | B, R$500 |
| Aluno novo, contrato de R$450 desde 18/12 | Dezembro | R$450 (primeiro contrato do mês) |
| Contrato termina em 05/12 sem substituto | Dezembro | Gera a mensalidade inteira |
| Contrato terminou em 30/11 | Dezembro | Não gera |
| A termina em 01/12, B começa em 02/12 | Dezembro | A (vigente no dia 1) |
| A termina em 31/12, B começa em 01/01 | Janeiro | B (vigente no dia 1) |
| Só existe um contrato `CANCELADO` no mês | Dezembro | Não gera |
| Contrato começa e termina no mesmo dia, 18/12 | Dezembro | Gera a mensalidade inteira (primeiro contrato do mês) |

### Proteção contra histórico inconsistente

Se **dois contratos diferentes** forem, pelas datas, vigentes no primeiro dia
da mesma competência:

- **não escolher em silêncio**;
- tratar o caso como inconsistência de dados;
- não gerar a mensalidade desse aluno e listar a inconsistência no
  relatório ou retorno da geração.

As regras atuais (um único `ATIVO`, reajuste sem sobreposição, criação
posterior ao último `ENCERRADO`) impedem esse estado. Ele só aparece com dados
antigos ou alterados direto no banco.

### Ponto em aberto

- **Dois contratos começando no mesmo dia dentro do mês**, sem nenhum vigente
  no dia 1. As regras atuais também impedem esse estado. A sugestão é tratá-lo
  igual à inconsistência acima, mas isso ainda não foi aprovado.
