const { Router } = require("express");
const router = Router();

const {
  verificarToken: authMiddleware,
} = require("../middlewares/auth.middleware");

const { login } = require("../controllers/usuario.controller");
const {
  solicitarRecuperacion,
  invitarUsuario,
  restablecerConToken,
  verificarToken,
  registroPublico,
  confirmarRegistro,
  cambiarClavePropia,
} = require("../controllers/auth.controller");
const validate = require("../middlewares/validate");
const { loginSchema } = require("../schemas/auth.schema");

router.post("/login", validate(loginSchema), login);
router.post("/recuperar", solicitarRecuperacion);
router.post("/solicitar-recuperacion", solicitarRecuperacion);
router.get("/verificar-token", verificarToken);
router.post("/reset-password", restablecerConToken);
router.post("/restablecer-con-token", restablecerConToken);
router.patch("/cambiar-clave", authMiddleware, cambiarClavePropia);
router.post("/registro-publico", registroPublico);
router.post("/confirmar-registro", confirmarRegistro);
router.post("/invitar", authMiddleware, invitarUsuario);

module.exports = router;