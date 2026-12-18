import { prisma } from '../../database/prisma.js';
import { AppError } from '../../errors/app.error.js';
import { dataDeHoje } from '../../utils/datas.js';

async function listar(organizacaoId) {
  const alunos = await prisma.aluno.findMany({
    where: {
      organizacaoId,
    },
    include: {
      responsavel: {
        select: {
          id: true,
          nome: true,
          telefone: true,
          endereco: true,
          status: true,
        },
      },
      contratos: {
        where: {
          status: 'ATIVO',
        },
        select: {
          id: true,
          valorMensal: true,
          diaVencimento: true,
          dataInicio: true,
          dataFim: true,
          status: true,
        },
      },
    },
    orderBy: {
      nome: 'asc',
    },
  });

  return alunos;
}

async function buscarResponsavelDaOrganizacao(
  responsavelId,
  organizacaoId
) {
  const responsavel = await prisma.responsavel.findFirst({
    where: {
      id: responsavelId,
      organizacaoId,
      status: 'ATIVO',
    },
  });

  if (!responsavel) {
    throw new AppError(
      'Responsável não encontrado ou inativo',
      404
    );
  }

  return responsavel;
}

async function buscarPorId(id, organizacaoId) {
  const aluno = await prisma.aluno.findFirst({
    where: {
      id,
      organizacaoId,
    },
    include: {
      responsavel: {
        select: {
          id: true,
          nome: true,
          telefone: true,
          endereco: true,
          status: true,
        },
      },
      contratos: {
        orderBy: {
          dataInicio: 'desc',
        },
        select: {
          id: true,
          valorMensal: true,
          diaVencimento: true,
          dataInicio: true,
          dataFim: true,
          status: true,
        },
      },
    },
  });

  if (!aluno) {
    throw new AppError('Aluno não encontrado', 404);
  }

  return aluno;
}

async function criar(dados, organizacaoId) {
  if (dados.dataInicio > dataDeHoje()) {
    throw new AppError(
      'A data de início do aluno não pode ser futura',
      400
    );
  }

  await buscarResponsavelDaOrganizacao(
    dados.responsavelId,
    organizacaoId
  );

  const alunoCriado = await prisma.$transaction(
    async (transacao) => {
      const aluno = await transacao.aluno.create({
        data: {
          nome: dados.nome,
          escola: dados.escola,
          turno: dados.turno,
          observacoes: dados.observacoes,
          dataEntrada: dados.dataInicio,
          responsavelId: dados.responsavelId,
          organizacaoId,
        },
      });

      await transacao.contrato.create({
        data: {
          valorMensal: dados.valorMensal,
          diaVencimento: dados.diaVencimento,
          dataInicio: dados.dataInicio,
          status: 'ATIVO',
          alunoId: aluno.id,
          organizacaoId,
        },
      });

      return aluno;
    }
  );

  return buscarPorId(alunoCriado.id, organizacaoId);
}

async function atualizar(id, dados, organizacaoId) {
  await buscarPorId(id, organizacaoId);

  await buscarResponsavelDaOrganizacao(
    dados.responsavelId,
    organizacaoId
  );

  const aluno = await prisma.aluno.update({
    where: {
      id,
    },
    data: {
      nome: dados.nome,
      escola: dados.escola,
      turno: dados.turno,
      responsavelId: dados.responsavelId,
      observacoes: dados.observacoes,
    },
  });

  return buscarPorId(aluno.id, organizacaoId);
}

async function inativar(id, organizacaoId) {
  await buscarPorId(id, organizacaoId);

  const aluno = await prisma.$transaction(
    async (transacao) => {
      const alunoInativado = await transacao.aluno.update({
        where: {
          id,
        },
        data: {
          status: 'INATIVO',
        },
      });

      await transacao.contrato.updateMany({
        where: {
          alunoId: id,
          organizacaoId,
          status: 'ATIVO',
        },
        data: {
          status: 'ENCERRADO',
          dataFim: new Date(),
        },
      });

      return alunoInativado;
    }
  );

  return buscarPorId(aluno.id, organizacaoId);
}

export const alunosService = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  inativar,
};