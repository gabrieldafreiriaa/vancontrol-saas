import { contratosService } from './contratos.service.js';

async function listarPorAluno(req, res, next) {
  try {
    const contratos = await contratosService.listarPorAluno(
      req.validated.params.alunoId,
      req.usuario.organizacaoId
    );

    return res.status(200).json(contratos);
  } catch (error) {
    return next(error);
  }
}

async function buscarAtivoPorAluno(req, res, next) {
  try {
    const contrato = await contratosService.buscarAtivoPorAluno(
      req.validated.params.alunoId,
      req.usuario.organizacaoId
    );

    return res.status(200).json(contrato);
  } catch (error) {
    return next(error);
  }
}

async function criar(req, res, next) {
  try {
    const contrato = await contratosService.criar(
      req.validated.params.alunoId,
      req.validated.body,
      req.usuario.organizacaoId
    );

    return res.status(201).json(contrato);
  } catch (error) {
    return next(error);
  }
}

async function reajustar(req, res, next) {
  try {
    const resultado = await contratosService.reajustar(
      req.validated.params.alunoId,
      req.validated.body,
      req.usuario.organizacaoId
    );

    return res.status(201).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function corrigir(req, res, next) {
  try {
    const contrato = await contratosService.corrigir(
      req.validated.params.id,
      req.validated.body,
      req.usuario.organizacaoId
    );

    return res.status(200).json(contrato);
  } catch (error) {
    return next(error);
  }
}

async function encerrar(req, res, next) {
  try {
    const contrato = await contratosService.encerrar(
      req.validated.params.id,
      req.usuario.organizacaoId
    );

    return res.status(200).json(contrato);
  } catch (error) {
    return next(error);
  }
}

export const contratosController = {
  listarPorAluno,
  buscarAtivoPorAluno,
  criar,
  reajustar,
  corrigir,
  encerrar,
};
