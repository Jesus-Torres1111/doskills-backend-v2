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
router.post("/solicitudes/:id/responder-correo", ctrl.responderSolicitudCorreo);

router.get("/catalogos/ciiu", ctrl.buscarCatalogoCiiu);
router.post("/catalogos/ciiu", ctrl.crearCatalogoCiiu);
router.put("/catalogos/ciiu/:codigo", ctrl.actualizarCatalogoCiiu);
router.patch("/catalogos/ciiu/:codigo", ctrl.toggleEstadoCiiu);
router.delete("/catalogos/ciiu/:codigo", ctrl.eliminarCatalogoCiiu);

router.get("/equipo", ctrl.getEquipoPlataforma);
router.post("/equipo", ctrl.crearUsuarioPlataforma);
router.patch("/equipo/:id", ctrl.actualizarUsuarioPlataforma);

module.exports = router;