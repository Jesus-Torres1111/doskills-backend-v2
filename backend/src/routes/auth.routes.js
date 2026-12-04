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
} = require("../controllers/auth.controller");
const validate = require("../middlewares/validate");
const { loginSchema } = require("../schemas/auth.schema");

router.post("/login", validate(loginSchema), login);

// Recuperación y restablecimiento de contraseña
router.post("/recuperar", solicitarRecuperacion);
router.post("/solicitar-recuperacion", solicitarRecuperacion);

router.get("/verificar-token", verificarToken);
router.post("/reset-password", restablecerConToken);
router.post("/restablecer-con-token", restablecerConToken);

// Registro público con verificación OTP
router.post("/registro-publico", registroPublico);
router.post("/confirmar-registro", confirmarRegistro);

// Invitación de usuarios
router.post("/invitar", authMiddleware, invitarUsuario);

module.exports = router;