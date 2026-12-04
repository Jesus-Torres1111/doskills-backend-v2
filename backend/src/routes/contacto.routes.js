// backend/src/routes/contacto.routes.js
const express = require("express");
const router = express.Router();
const controller = require("../controllers/contacto.controller");

const { verificarToken } = require("../middlewares/auth.middleware");

router.post("/", controller.crearSolicitud);

router.get("/", verificarToken, controller.obtenerSolicitudes);
router.put("/:id/estado", verificarToken, controller.actualizarEstado);

module.exports = router;
