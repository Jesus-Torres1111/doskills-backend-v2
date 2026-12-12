const express = require('express');
const router = express.Router();
const {
  getConfiguracionEmpresa,
  updateEmpresa,
  createSede,
  updateSede,
  deleteSede,
  createAlcance,
  updateAlcance,
  deleteAlcance,
  createPeriodo,
  updatePeriodo,
  deletePeriodo,
  saveUsuarioEmpresa,
} = require('../controllers/configuracion.controller');
const { verificarToken, verificarRol, ROLES } = require('../middlewares/auth.middleware');

router.use(verificarToken);

router.get('/', getConfiguracionEmpresa);
router.put('/empresa', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), updateEmpresa);

router.post('/sedes', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), createSede);
router.put('/sedes/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), updateSede);
router.delete('/sedes/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), deleteSede);

router.post('/sedes/:idSede/alcances', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), createAlcance);
router.put('/alcances/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), updateAlcance);
router.delete('/alcances/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), deleteAlcance);

router.post('/alcances/:idAlcance/periodos', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), createPeriodo);
router.put('/periodos/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), updatePeriodo);
router.delete('/periodos/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN), deletePeriodo);

router.post('/usuarios', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN, ROLES.SOPORTE), saveUsuarioEmpresa);
router.put('/usuarios/:id', verificarRol(ROLES.ADMINISTRADOR, ROLES.SUPER_ADMIN, ROLES.SOPORTE), saveUsuarioEmpresa);

module.exports = router;