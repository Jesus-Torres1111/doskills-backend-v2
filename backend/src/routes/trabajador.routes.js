console.log("CARGANDO RUTAS NUEVAS DE TRABAJADOR");
const { Router } = require("express");
const router = Router();
const controller = require("../controllers/trabajador.controller");

const { verificarToken } = require("../middlewares/auth.middleware");

const multer = require("multer");
const upload = multer({ storage: multer.memoryStorage() });

router.get("/listado", verificarToken, controller.getTrabajadoresSelect);

router.post(
  "/upload-masivo",
  verificarToken,
  upload.array("firmas"),
  controller.cargaMasivaFirmas,
);

router.post(
  "/importar-excel",
  verificarToken,
  upload.single("excel"),
  controller.importarExcelInteligente,
);

router.delete("/vaciar", verificarToken, controller.vaciarTrabajadores);

router.post(
  "/eliminar-varios",
  verificarToken,
  controller.eliminarVariosTrabajadores,
);

router.get("/", verificarToken, controller.obtenerTrabajadores);

router.post(
  "/",
  verificarToken,
  upload.single("firma"),
  controller.guardarTrabajador,
);

router.get("/:dni", verificarToken, controller.buscarPorDNI);

router.put(
  "/:id",
  verificarToken,
  upload.single("firma"),
  controller.actualizarTrabajador,
);

router.put("/:id/eliminar-firma", verificarToken, controller.eliminarFirma);
router.delete("/:id", verificarToken, controller.eliminarTrabajador);

module.exports = router;
