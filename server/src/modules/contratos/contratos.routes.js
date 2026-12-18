import { Router } from 'express';

import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { validateMiddleware } from '../../middlewares/validate.middleware.js';
import { contratosController } from './contratos.controller.js';
import {
  alunoIdSchema,
  contratoIdSchema,
  corrigirContratoSchema,
  criarContratoSchema,
  reajustarContratoSchema,
} from './contratos.validators.js';

const contratosRoutes = Router();

contratosRoutes.use(authMiddleware);

contratosRoutes.get(
  '/aluno/:alunoId',
  validateMiddleware(alunoIdSchema),
  contratosController.listarPorAluno
);

contratosRoutes.get(
  '/ativo/:alunoId',
  validateMiddleware(alunoIdSchema),
  contratosController.buscarAtivoPorAluno
);

contratosRoutes.post(
  '/:alunoId',
  validateMiddleware(criarContratoSchema),
  contratosController.criar
);

contratosRoutes.post(
  '/:alunoId/reajustar',
  validateMiddleware(reajustarContratoSchema),
  contratosController.reajustar
);

contratosRoutes.patch(
  '/:id/corrigir',
  validateMiddleware(corrigirContratoSchema),
  contratosController.corrigir
);

contratosRoutes.patch(
  '/:id/encerrar',
  validateMiddleware(contratoIdSchema),
  contratosController.encerrar
);

export default contratosRoutes;
