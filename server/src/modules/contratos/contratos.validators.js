import { z } from 'zod';

const idPositivo = z.coerce
  .number()
  .int('ID deve ser um número inteiro')
  .positive('ID deve ser maior que zero');

// Operações financeiras usam objeto estrito: campo desconhecido gera 400
// em vez de ser ignorado em silêncio (ex.: mandar dataInicio na correção).
const camposNaoPermitidos = {
  error: (issue) =>
    issue.code === 'unrecognized_keys'
      ? `Campo(s) não permitido(s): ${issue.keys.join(', ')}`
      : undefined,
};

const dadosContratoSchema = z.strictObject({
  valorMensal: z.coerce
    .number()
    .positive('Valor mensal deve ser maior que zero'),
  diaVencimento: z.coerce
    .number()
    .int('Dia de vencimento deve ser um número inteiro')
    .min(1, 'Dia de vencimento deve ser no mínimo 1')
    .max(31, 'Dia de vencimento deve ser no máximo 31'),
  // Formato AAAA-MM-DD: rejeita datas impossíveis (ex.: 2027-02-30)
  // e sempre gera meia-noite UTC, o que deixa o cálculo da dataFim exato.
  dataInicio: z.iso
    .date({ message: 'Data de início inválida (use AAAA-MM-DD)' })
    .transform((data) => new Date(data)),
}, camposNaoPermitidos);

export const alunoIdSchema = z.object({
  params: z.object({
    alunoId: idPositivo,
  }),
});

export const contratoIdSchema = z.object({
  params: z.object({
    id: idPositivo,
  }),
});

export const criarContratoSchema = z.object({
  params: z.object({
    alunoId: idPositivo,
  }),
  body: dadosContratoSchema,
});

export const reajustarContratoSchema = z.object({
  params: z.object({
    alunoId: idPositivo,
  }),
  body: dadosContratoSchema,
});

export const corrigirContratoSchema = z.object({
  params: z.object({
    id: idPositivo,
  }),
  body: z
    .strictObject({
      valorMensal: z.coerce
        .number()
        .positive('Valor mensal deve ser maior que zero')
        .optional(),
      diaVencimento: z.coerce
        .number()
        .int('Dia de vencimento deve ser um número inteiro')
        .min(1, 'Dia de vencimento deve ser no mínimo 1')
        .max(31, 'Dia de vencimento deve ser no máximo 31')
        .optional(),
    }, camposNaoPermitidos)
    .refine(
      (dados) =>
        dados.valorMensal !== undefined || dados.diaVencimento !== undefined,
      { message: 'Informe valorMensal e/ou diaVencimento' }
    ),
});
