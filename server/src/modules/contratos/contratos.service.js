import { prisma } from '../../database/prisma.js';
import { AppError } from '../../errors/app.error.js';
import {
  calcularDataVencimento,
  dataDeHoje,
  mesReferenciaAtual,
} from '../../utils/datas.js';

const UM_DIA_EM_MS = 24 * 60 * 60 * 1000;

function garantirDataNaoFutura(dataInicio, mensagem) {
  if (dataInicio > dataDeHoje()) {
    throw new AppError(mensagem, 400);
  }
}

async function buscarAlunoDaOrganizacao(alunoId, organizacaoId) {
  const aluno = await prisma.aluno.findFirst({
    where: {
      id: alunoId,
      organizacaoId,
    },
  });

  if (!aluno) {
    throw new AppError('Aluno não encontrado', 404);
  }

  return aluno;
}

async function buscarAlunoAtivoDaOrganizacao(alunoId, organizacaoId) {
  const aluno = await buscarAlunoDaOrganizacao(alunoId, organizacaoId);

  if (aluno.status !== 'ATIVO') {
    throw new AppError('Aluno inativo', 400);
  }

  return aluno;
}

async function buscarContratoDaOrganizacao(id, organizacaoId) {
  const contrato = await prisma.contrato.findFirst({
    where: {
      id,
      organizacaoId,
    },
  });

  if (!contrato) {
    throw new AppError('Contrato não encontrado', 404);
  }

  return contrato;
}

async function listarPorAluno(alunoId, organizacaoId) {
  await buscarAlunoDaOrganizacao(alunoId, organizacaoId);

  const contratos = await prisma.contrato.findMany({
    where: {
      alunoId,
      organizacaoId,
    },
    orderBy: [{ dataInicio: 'desc' }, { id: 'desc' }],
  });

  return contratos;
}

async function buscarContratoAtivo(alunoId, organizacaoId) {
  const contrato = await prisma.contrato.findFirst({
    where: {
      alunoId,
      organizacaoId,
      status: 'ATIVO',
    },
  });

  if (!contrato) {
    throw new AppError('Contrato ativo não encontrado', 404);
  }

  return contrato;
}

async function buscarAtivoPorAluno(alunoId, organizacaoId) {
  await buscarAlunoDaOrganizacao(alunoId, organizacaoId);

  return buscarContratoAtivo(alunoId, organizacaoId);
}

async function criar(alunoId, dados, organizacaoId) {
  await buscarAlunoAtivoDaOrganizacao(alunoId, organizacaoId);

  garantirDataNaoFutura(
    dados.dataInicio,
    'A data de início do contrato não pode ser futura'
  );

  return prisma.$transaction(async (transacao) => {
    // Trava a linha do aluno até o fim da transaction: duas criações
    // simultâneas para o mesmo aluno passam por aqui uma de cada vez,
    // e a segunda já enxerga o contrato criado pela primeira.
    await transacao.$queryRaw`
      SELECT id FROM "Aluno" WHERE id = ${alunoId} FOR UPDATE
    `;

    const contratoAtivo = await transacao.contrato.findFirst({
      where: {
        alunoId,
        organizacaoId,
        status: 'ATIVO',
      },
    });

    if (contratoAtivo) {
      throw new AppError('Aluno já possui contrato ativo', 409);
    }

    // Evita sobreposição com o último contrato que chegou a vigorar.
    // Contratos CANCELADOS nunca vigoraram, então não entram na conta.
    const ultimoEncerrado = await transacao.contrato.findFirst({
      where: {
        alunoId,
        organizacaoId,
        status: 'ENCERRADO',
      },
      orderBy: {
        dataFim: 'desc',
      },
    });

    if (ultimoEncerrado && dados.dataInicio <= ultimoEncerrado.dataFim) {
      throw new AppError(
        'A data de início deve ser posterior ao fim do último contrato do aluno',
        400
      );
    }

    return transacao.contrato.create({
      data: {
        valorMensal: dados.valorMensal,
        diaVencimento: dados.diaVencimento,
        dataInicio: dados.dataInicio,
        status: 'ATIVO',
        alunoId,
        organizacaoId,
      },
    });
  });
}

async function reajustar(alunoId, dados, organizacaoId) {
  await buscarAlunoAtivoDaOrganizacao(alunoId, organizacaoId);

  const contratoAtual = await buscarContratoAtivo(alunoId, organizacaoId);

  garantirDataNaoFutura(
    dados.dataInicio,
    'A data de início do reajuste não pode ser futura'
  );

  // O contrato antigo termina no dia anterior ao início do novo,
  // assim os períodos nunca se sobrepõem.
  const dataFim = new Date(dados.dataInicio.getTime() - UM_DIA_EM_MS);

  if (dataFim < contratoAtual.dataInicio) {
    throw new AppError(
      'Data de início do reajuste deve ser posterior à data de início do contrato atual',
      400
    );
  }

  return prisma.$transaction(async (transacao) => {
    // updateMany com status ATIVO no where funciona como trava:
    // se outra requisição já encerrou este contrato, nada é atualizado
    // e a transaction é desfeita, evitando dois contratos ativos.
    const encerramento = await transacao.contrato.updateMany({
      where: {
        id: contratoAtual.id,
        organizacaoId,
        status: 'ATIVO',
      },
      data: {
        status: 'ENCERRADO',
        dataFim,
      },
    });

    if (encerramento.count === 0) {
      throw new AppError(
        'O contrato ativo foi alterado por outra operação. Tente novamente.',
        409
      );
    }

    const contratoNovo = await transacao.contrato.create({
      data: {
        valorMensal: dados.valorMensal,
        diaVencimento: dados.diaVencimento,
        dataInicio: dados.dataInicio,
        status: 'ATIVO',
        alunoId,
        organizacaoId,
      },
    });

    const contratoAnterior = await transacao.contrato.findUnique({
      where: {
        id: contratoAtual.id,
      },
    });

    return {
      contratoAnterior,
      contratoNovo,
    };
  });
}

async function encerrar(id, organizacaoId) {
  const contrato = await buscarContratoDaOrganizacao(id, organizacaoId);

  if (contrato.status !== 'ATIVO') {
    throw new AppError('Contrato não está ativo', 400);
  }

  const hoje = dataDeHoje();
  const amanha = new Date(hoje.getTime() + UM_DIA_EM_MS);

  // Contrato que ainda não começou nunca vigorou: é cancelado, sem dataFim.
  // Contrato que já começou (ou começa hoje) é encerrado com dataFim = hoje.
  const aindaNaoComecou = contrato.dataInicio >= amanha;

  const dadosEncerramento = aindaNaoComecou
    ? { status: 'CANCELADO' }
    : { status: 'ENCERRADO', dataFim: hoje };

  // Mesmo cuidado do reajuste: só altera se o contrato ainda estiver ATIVO.
  const encerramento = await prisma.contrato.updateMany({
    where: {
      id: contrato.id,
      organizacaoId,
      status: 'ATIVO',
    },
    data: dadosEncerramento,
  });

  if (encerramento.count === 0) {
    throw new AppError(
      'O contrato foi alterado por outra operação. Tente novamente.',
      409
    );
  }

  return prisma.contrato.findUnique({
    where: {
      id: contrato.id,
    },
  });
}

// Mensalidade recém-gerada que ainda não teve nenhum efeito financeiro:
// é do mês atual, não foi cancelada, não recebeu pagamento e ninguém
// alterou o status dela manualmente. ATRASADO sozinho não bloqueia
// (ex.: cadastro feito dia 18 com vencimento configurado para dia 10).
function mensalidadeIntocada(mensalidade, mesAtual) {
  return (
    mensalidade.mesReferencia === mesAtual &&
    mensalidade.status !== 'CANCELADO' &&
    mensalidade.statusManual === false &&
    Number(mensalidade.valorPago) === 0 &&
    mensalidade._count.pagamentos === 0
  );
}

// Correção de digitação no mesmo dia: altera o próprio contrato, sem
// encerrar nem criar outro, porque o valor errado nunca chegou a valer.
// Se já existir a mensalidade do mês atual ainda intocada, ela é
// corrigida junto. Qualquer outro caso é reajuste e preserva histórico.
async function corrigir(id, dados, organizacaoId) {
  const contrato = await prisma.contrato.findFirst({
    where: {
      id,
      organizacaoId,
    },
    include: {
      mensalidades: {
        include: {
          _count: { select: { pagamentos: true } },
        },
      },
    },
  });

  if (!contrato) {
    throw new AppError('Contrato não encontrado', 404);
  }

  if (contrato.status !== 'ATIVO') {
    throw new AppError('Contrato não está ativo', 400);
  }

  const hoje = dataDeHoje();
  const amanha = new Date(hoje.getTime() + UM_DIA_EM_MS);

  if (contrato.dataInicio < hoje) {
    throw new AppError(
      'Contrato já está em vigência e deve ser alterado por reajuste',
      400
    );
  }

  if (contrato.dataInicio >= amanha) {
    throw new AppError(
      'Somente contratos que começam hoje podem ser corrigidos',
      400
    );
  }

  const mesAtual = mesReferenciaAtual();
  const todasIntocadas = contrato.mensalidades.every((mensalidade) =>
    mensalidadeIntocada(mensalidade, mesAtual)
  );

  if (!todasIntocadas) {
    throw new AppError(
      'Contrato já possui mensalidade gerada e não pode ser corrigido diretamente',
      409
    );
  }

  return prisma.$transaction(async (transacao) => {
    // Só altera se o contrato ainda estiver ATIVO (mesma trava do reajuste).
    const correcao = await transacao.contrato.updateMany({
      where: {
        id: contrato.id,
        organizacaoId,
        status: 'ATIVO',
      },
      data: {
        valorMensal: dados.valorMensal,
        diaVencimento: dados.diaVencimento,
      },
    });

    if (correcao.count === 0) {
      throw new AppError(
        'O contrato foi alterado por outra operação. Tente novamente.',
        409
      );
    }

    for (const mensalidade of contrato.mensalidades) {
      // Repete as condições no where: se um pagamento entrou entre a
      // verificação e agora, nada é alterado e a transaction é desfeita.
      const atualizacao = await transacao.mensalidade.updateMany({
        where: {
          id: mensalidade.id,
          organizacaoId,
          mesReferencia: mesAtual,
          status: { not: 'CANCELADO' },
          statusManual: false,
          valorPago: 0,
          pagamentos: { none: {} },
        },
        data: {
          valorCobrado: dados.valorMensal,
          dataVencimento:
            dados.diaVencimento === undefined
              ? undefined
              : calcularDataVencimento(
                  mensalidade.mesReferencia,
                  dados.diaVencimento
                ),
        },
      });

      if (atualizacao.count === 0) {
        throw new AppError(
          'Contrato já possui mensalidade gerada e não pode ser corrigido diretamente',
          409
        );
      }
    }

    return transacao.contrato.findUnique({
      where: {
        id: contrato.id,
      },
      include: {
        mensalidades: true,
      },
    });
  });
}

export const contratosService = {
  listarPorAluno,
  buscarAtivoPorAluno,
  criar,
  reajustar,
  corrigir,
  encerrar,
};
