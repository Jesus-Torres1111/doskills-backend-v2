const { Router } = require("express");
const multer = require("multer");
const {
  listarEmpresasSaaS,
  obtenerDetalleEmpresaSaaS,
  listarUsuariosEmpresaSaaS,
  obtenerConfiguracion,
  actualizarConfiguracion,
  toggleBotGlobal,
  crearEmpresa,
  actualizarEmpresa,
  toggleEstadoEmpresa,
  obtenerSedesEmpresa,
} = require("../controllers/empresa.controller");
const { verificarToken } = require("../middlewares/auth.middleware");

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.get("/saas/empresas", verificarToken, listarEmpresasSaaS);
router.get("/saas/empresas/:id", verificarToken, obtenerDetalleEmpresaSaaS);
router.get(
  "/saas/empresas/:id/usuarios",
  verificarToken,
  listarUsuariosEmpresaSaaS,
);
router.put(
  "/saas/empresas/:id",
  verificarToken,
  upload.single("logo"),
  actualizarEmpresa,
);
router.patch("/saas/empresas/:id/toggle", verificarToken, toggleEstadoEmpresa);

router.post("/", verificarToken, crearEmpresa);
router.get("/", obtenerConfiguracion);
router.put("/", verificarToken, actualizarConfiguracion);
router.put("/toggle-bot", verificarToken, toggleBotGlobal);
router.get("/mis-sedes", verificarToken, obtenerSedesEmpresa);

module.exports = router;