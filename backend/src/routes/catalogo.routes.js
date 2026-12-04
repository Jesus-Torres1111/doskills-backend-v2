const express = require('express');
const router = express.Router();
const {
  getCatalogoCiiu,
  getCatalogoCiiuAdmin,
  createCatalogoCiiu,
  updateCatalogoCiiu,
  toggleEstadoCatalogoCiiu,
  getCatalogoUbigeo,
} = require('../controllers/catalogo.controller');
const { verificarToken, verificarRol, ROLES } = require('../middlewares/auth.middleware');

router.get('/ciiu', getCatalogoCiiu);
router.get('/ubigeos', getCatalogoUbigeo);

router.use('/ciiu/admin', verificarToken, verificarRol(ROLES.SUPER_ADMIN, ROLES.SOPORTE));

router.get('/ciiu/admin', getCatalogoCiiuAdmin);
router.post('/ciiu/admin', createCatalogoCiiu);
router.put('/ciiu/admin/:codigo', updateCatalogoCiiu);
router.patch('/ciiu/admin/:codigo/estado', toggleEstadoCatalogoCiiu);

module.exports = router;