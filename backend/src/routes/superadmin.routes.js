const { Router } = require("express");
const router = Router();
const { verificarToken } = require("../middlewares/auth.middleware");
const ctrl = require("../controllers/superadmin.controller");

router.use(verificarToken);

router.get("/resumen", ctrl.getResumenPlataforma);
router.get("/empresas/:id", ctrl.getDetalleEmpresa);
router.patch("/empresas/:id", ctrl.actualizarEmpresaSaaS);

router.post("/usuarios/:id/reset-clave", ctrl.resetClaveUsuarioSoporte);

router.get("/solicitudes", ctrl.getSolicitudesContacto);
router.patch("/solicitudes/:id", ctrl.actualizarEstadoSolicitud);

router.get("/catalogos/ciiu", ctrl.buscarCatalogoCiiu);
router.patch("/catalogos/ciiu/:codigo", ctrl.toggleEstadoCiiu);

router.get("/equipo", ctrl.getEquipoPlataforma);
router.post("/equipo", ctrl.crearUsuarioPlataforma);

module.exports = router;