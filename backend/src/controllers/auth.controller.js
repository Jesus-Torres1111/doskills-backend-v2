const prisma = require("../utils/db");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { sendEmailConPlantilla, sendEmailManual } = require("../utils/mailer");
const { ROLES } = require("../middlewares/auth.middleware");

const solicitarRecuperacion = async (req, res) => {
  try {
    const { usuario, correo, email, rol } = req.body;
    const identificador = (usuario || correo || email || "").trim();

    if (!identificador) {
      return res.status(400).json({
        error: "Ingresa tu correo electrónico o nombre de usuario.",
      });
    }

    const user = await prisma.usuarios.findFirst({
      where: {
        OR: [
          { usuario: identificador },
          { email: identificador.toLowerCase() },
        ],
      },
    });

    if (!user || !user.email) {
      return res.status(404).json({
        error: "No encontramos ninguna cuenta asociada a ese correo o usuario.",
      });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expira = new Date(Date.now() + 30 * 60 * 1000);

    await prisma.usuarios.update({
      where: { id_usuario: user.id_usuario },
      data: {
        reset_token: token,
        reset_token_exp: expira,
        solicita_reset: true,
      },
    });

    const frontendUrl = (
      req.headers.origin ||
      process.env.FRONTEND_URL ||
      "http://localhost:3000"
    ).replace(/\/$/, "");
    const resetUrl = `${frontendUrl}/reset-password?token=${token}`;

    const htmlCorreo = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; color: #0f172a;">
        <p style="font-size: 12px; font-weight: bold; letter-spacing: 0.15em; color: #2563eb; text-transform: uppercase; margin: 0 0 8px;">DOSKILLS · RECUPERACIÓN DE ACCESO</p>
        <h2 style="margin: 0 0 12px; font-size: 22px;">Restablece tu contraseña</h2>
        <p style="font-size: 14px; color: #475569; line-height: 1.5;">
          Hola <strong>${user.nombre || user.usuario}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta (${rol || user.rol || "Usuario"}).
        </p>
        <div style="margin: 26px 0; text-align: center;">
          <a href="${resetUrl}" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 14px; font-weight: bold; text-decoration: none; padding: 14px 28px; border-radius: 12px;">
            Crear nueva contraseña
          </a>
        </div>
        <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin: 0 0 10px;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:
        </p>
        <p style="font-size: 11px; color: #2563eb; word-break: break-all; margin: 0 0 16px;">
          ${resetUrl}
        </p>
        <p style="font-size: 12px; color: #94a3b8; margin: 0;">
          Este enlace es válido por 30 minutos. Si no solicitaste este cambio, puedes ignorar este mensaje.
        </p>
      </div>
    `;

    const enviado = await sendEmailManual(
      user.email,
      "Restablece tu contraseña en DoSkills",
      htmlCorreo
    );

    if (!enviado) {
      return res.status(502).json({
        error: "No se pudo enviar el correo de recuperación. Verifica la configuración de Brevo en el servidor.",
      });
    }

    return res.json({
      message: "Te hemos enviado un enlace de recuperación a tu correo registrado.",
      email: user.email,
    });
  } catch (error) {
    console.error("Error en solicitarRecuperacion:", error);
    return res.status(500).json({ error: "Error al procesar la solicitud de recuperación." });
  }
};

const invitarUsuario = async (req, res) => {
  try {
    const { email, rol, id_empresa } = req.body;

    let empresaDestino = 1;

    if (req.user?.rol?.toUpperCase() === "SOPORTE" || req.user?.rol?.toUpperCase() === "SUPER_ADMIN") {
      if (!id_empresa) {
        return res.status(400).json({ error: "Falta especificar la empresa" });
      }
      empresaDestino = Number(id_empresa);
    } else {
      empresaDestino = req.user?.id_empresa || 1;
    }

    const existe = await prisma.usuarios.findUnique({ where: { email } });
    if (existe) {
      return res
        .status(400)
        .json({ error: "El usuario ya está registrado en el sistema." });
    }

    const inviteToken = jwt.sign(
      { email, rol, type: "INVITE", id_empresa: empresaDestino },
      process.env.JWT_SECRET || "secret_key",
      { expiresIn: "24h" },
    );

    const frontendUrl =
      req.headers.origin || process.env.FRONTEND_URL || "http://localhost:3000";
    const resetUrl = `${frontendUrl}/reset-password?inviteToken=${inviteToken}`;

    const enviado = await sendEmailConPlantilla(email, 3, {
      reset_link: resetUrl,
      rol: rol || "Usuario",
      ROL: (rol || "Usuario").toUpperCase(),
    });

    if (!enviado) throw new Error("Fallo al enviar el correo por Brevo");

    return res.json({ message: "Invitación enviada con éxito." });
  } catch (error) {
    console.error("Error al enviar invitación:", error);
    return res
      .status(500)
      .json({ error: "Error al enviar la invitación por correo." });
  }
};

const restablecerConToken = async (req, res) => {
  try {
    const { token, inviteToken, password, nombre, usuario } = req.body;

    if (!password || String(password).length < 6) {
      return res
        .status(400)
        .json({ error: "La nueva contraseña debe tener al menos 6 caracteres." });
    }

    if (inviteToken) {
      const decoded = jwt.verify(
        inviteToken,
        process.env.JWT_SECRET || "secret_key",
      );
      if (decoded.type !== "INVITE") throw new Error("Token inválido");

      if (!usuario) {
        return res
          .status(400)
          .json({ error: "El nombre de usuario es obligatorio." });
      }

      const usuarioExiste = await prisma.usuarios.findUnique({
        where: { usuario: usuario },
      });

      if (usuarioExiste) {
        return res.status(400).json({
          error: "Ese nombre de usuario ya está en uso. Por favor, elige otro.",
        });
      }

      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(password, salt);

      await prisma.usuarios.create({
        data: {
          email: decoded.email,
          rol: decoded.rol,
          id_empresa: decoded.id_empresa,
          usuario: usuario,
          nombre: nombre,
          contrasena: hash,
          estado: true,
        },
      });

      return res.json({ message: "Registro completado con éxito." });
    }

    if (!token) {
      return res.status(400).json({ error: "El token de recuperación es obligatorio." });
    }

    const user = await prisma.usuarios.findFirst({
      where: {
        reset_token: token,
        reset_token_exp: { gt: new Date() },
      },
    });

    if (!user) {
      return res
        .status(404)
        .json({ error: "El enlace de recuperación es inválido o ha expirado." });
    }

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);

    await prisma.usuarios.update({
      where: { id_usuario: user.id_usuario },
      data: {
        nombre: nombre || user.nombre,
        contrasena: hash,
        reset_token: null,
        reset_token_exp: null,
        solicita_reset: false,
        estado: true,
      },
    });

    return res.json({
      message: "Contraseña actualizada con éxito.",
      usuario: user.usuario,
      email: user.email,
    });
  } catch (error) {
    console.error("Error en restablecerConToken:", error);
    return res.status(500).json({ error: "No se pudo restablecer la contraseña." });
  }
};

const verificarToken = async (req, res) => {
  try {
    const { token, inviteToken } = req.query;

    if (inviteToken) {
      const decoded = jwt.verify(
        inviteToken,
        process.env.JWT_SECRET || "secret_key",
      );
      return res.json({
        email: decoded.email,
        rol: decoded.rol,
        nombre: "",
        isInvite: true,
      });
    }

    if (!token) return res.status(400).json({ error: "Token requerido" });

    const user = await prisma.usuarios.findFirst({
      where: {
        reset_token: String(token),
        reset_token_exp: { gt: new Date() },
      },
    });

    if (!user) {
      return res.status(404).json({ error: "El enlace es inválido o ha expirado." });
    }

    return res.json({
      email: user.email,
      usuario: user.usuario,
      rol: user.rol,
      nombre: user.nombre,
      isInvite: false,
    });
  } catch (error) {
    return res.status(500).json({ error: "Error al verificar el enlace." });
  }
};

const registroPublico = async (req, res) => {
  try {
    const { ruc, razonSocial, correo, nombres } = req.body;

    if (!ruc || String(ruc).length !== 11 || !razonSocial?.trim() || !correo?.includes("@")) {
      return res.status(400).json({ error: "RUC, razón social y correo corporativo son obligatorios." });
    }

    const emailLimpio = correo.trim().toLowerCase();

    const correoExiste = await prisma.usuarios.findUnique({
      where: { email: emailLimpio },
    });
    if (correoExiste) {
      return res.status(409).json({ error: "Este correo ya está registrado en DoSkills." });
    }

    const rucExiste = await prisma.empresa.findFirst({
      where: { ruc: String(ruc).trim() },
    });
    if (rucExiste) {
      return res.status(409).json({ error: "Este RUC ya cuenta con una empresa registrada." });
    }

    const codigoOtp = String(Math.floor(1000 + Math.random() * 9000));
    const codigoHash = await bcrypt.hash(codigoOtp, 10);
    const expiraEn = new Date(Date.now() + 10 * 60 * 1000);

    await prisma.verificacion_registro.updateMany({
      where: { correo: emailLimpio, usado: false },
      data: { usado: true },
    });

    await prisma.verificacion_registro.create({
      data: {
        correo: emailLimpio,
        codigo_hash: codigoHash,
        intentos: 0,
        expira_en: expiraEn,
        usado: false,
      },
    });

    const htmlCorreo = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; color: #0f172a;">
        <p style="font-size: 12px; font-weight: bold; letter-spacing: 0.15em; color: #2563eb; text-transform: uppercase; margin: 0 0 8px;">DOSKILLS · VERIFICACIÓN DE CUENTA</p>
        <h2 style="margin: 0 0 12px; font-size: 22px;">Confirma tu correo corporativo</h2>
        <p style="font-size: 14px; color: #475569; line-height: 1.5;">
          Hola <strong>${nombres || "Administrador"}</strong>, estás registrando a <strong>${razonSocial.trim()}</strong> en DoSkills. Usa el siguiente código de 4 dígitos para confirmar tu solicitud:
        </p>
        <div style="margin: 24px 0; padding: 18px; background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; text-align: center;">
          <span style="font-family: monospace; font-size: 32px; font-weight: bold; letter-spacing: 0.35em; color: #0f172a;">${codigoOtp}</span>
        </div>
        <p style="font-size: 12px; color: #64748b; margin: 0;">Este código vence en 10 minutos. Si no solicitaste este registro, ignora este mensaje.</p>
      </div>
    `;

    const correoEnviado = await sendEmailManual(
      emailLimpio,
      `${codigoOtp} es tu código de verificación en DoSkills`,
      htmlCorreo
    );

    if (!correoEnviado) {
      return res.status(502).json({
        error: "No se pudo enviar el correo de verificación. Verifica la configuración SMTP_FROM / API_BREVO en el servidor.",
      });
    }

    return res.json({
      message: "Código de verificación enviado a tu correo corporativo.",
    });
  } catch (error) {
    console.error("Error en registroPublico:", error);
    return res.status(500).json({ error: "No se pudo iniciar la verificación de registro." });
  }
};

const confirmarRegistro = async (req, res) => {
  try {
    const {
      codigo,
      ruc,
      numSedes,
      razonSocial,
      ciiuSeccion,
      ciiuDivision,
      ciiuActividad,
      actividadNombre,
      nombres,
      apellidoPaterno,
      apellidoMaterno,
      cargo,
      area,
      correo,
    } = req.body;

    if (!codigo || String(codigo).length !== 4 || !correo?.includes("@")) {
      return res.status(400).json({ error: "Código de 4 dígitos y correo son obligatorios." });
    }

    const emailLimpio = correo.trim().toLowerCase();

    const verificacion = await prisma.verificacion_registro.findFirst({
      where: {
        correo: emailLimpio,
        usado: false,
        expira_en: { gt: new Date() },
      },
      orderBy: { id_verificacion: "desc" },
    });

    if (!verificacion) {
      return res.status(400).json({ error: "El código ha expirado o no existe. Solicita uno nuevo." });
    }

    if (verificacion.intentos >= 5) {
      return res.status(429).json({ error: "Demasiados intentos fallidos. Genera un nuevo código." });
    }

    const esValido = await bcrypt.compare(String(codigo).trim(), verificacion.codigo_hash);
    if (!esValido) {
      await prisma.verificacion_registro.update({
        where: { id_verificacion: verificacion.id_verificacion },
        data: { intentos: { increment: 1 } },
      });
      return res.status(400).json({ error: "Código de verificación incorrecto." });
    }

    const claveTemporal = `Ds${String(ruc).slice(-4)}${Math.floor(100 + Math.random() * 900)}!`;
    const claveHash = await bcrypt.hash(claveTemporal, 10);

    const baseUsuario = emailLimpio.split("@")[0].replace(/[^a-z0-9]/g, "").slice(0, 35);
    const usuarioUnico = `${baseUsuario}_${Math.floor(100 + Math.random() * 900)}`;

    const resultado = await prisma.$transaction(async (tx) => {
      await tx.verificacion_registro.update({
        where: { id_verificacion: verificacion.id_verificacion },
        data: { usado: true },
      });

      const nuevaEmpresa = await tx.empresa.create({
        data: {
          nombre: razonSocial.trim().slice(0, 100),
          ruc: String(ruc).trim().slice(0, 20),
          numero_sedes: numSedes || "1 a 5 sedes",
          ciiu_seccion: ciiuSeccion || null,
          ciiu_division: ciiuDivision || null,
          ciiu_actividad: ciiuActividad || null,
          actividad_economica: (actividadNombre || ciiuActividad || "Actividad General").slice(0, 50),
          codigo_formato: "FOR-SST-001",
          revision_actual: "01",
          estado: false,
        },
      });

      const sedePrincipal = await tx.sede.create({
        data: {
          id_empresa: nuevaEmpresa.id_empresa,
          nombre: `Sede Principal · ${razonSocial.trim().slice(0, 60)}`,
          departamento: "Por definir",
          provincia: "Por definir",
          distrito: "Por definir",
          direccion: "Dirección principal",
          es_principal: true,
        },
      });

      const adminUsuario = await tx.usuarios.create({
        data: {
          id_empresa: nuevaEmpresa.id_empresa,
          nombre: nombres.trim(),
          apellidos: `${apellidoPaterno || ""} ${apellidoMaterno || ""}`.trim(),
          cargo: cargo || "Administrador",
          area: area || "Gestión",
          usuario: usuarioUnico,
          email: emailLimpio,
          contrasena: claveHash,
          rol: ROLES.ADMINISTRADOR,
          id_sede: sedePrincipal.id_sede,
          solicita_reset: true,
          estado: false,
        },
      });

      return { nuevaEmpresa, sedePrincipal, adminUsuario };
    });

    return res.status(201).json({
      message: "Solicitud verificada. Tu empresa quedó pendiente de aprobación por soporte.",
      pendienteAprobacion: true,
      credenciales: {
        usuario: resultado.adminUsuario.usuario,
        correo: resultado.adminUsuario.email,
        claveTemporal,
      },
      empresa: resultado.nuevaEmpresa,
    });
  } catch (error) {
    console.error("Error en confirmarRegistro:", error);
    return res.status(500).json({ error: "No se pudo completar el registro en la base de datos." });
  }
};

const cambiarClavePropia = async (req, res) => {
  try {
    const id_usuario = req.user?.id_usuario || req.user?.id;
    const { claveActual, nuevaClave } = req.body;

    if (!id_usuario) {
      return res.status(401).json({ error: "Sesión no válida." });
    }

    if (!claveActual || !nuevaClave) {
      return res.status(400).json({ error: "Debes completar todos los campos." });
    }

    if (String(nuevaClave).length < 6) {
      return res.status(400).json({
        error: "La nueva contraseña debe tener al menos 6 caracteres.",
      });
    }

    if (claveActual === nuevaClave) {
      return res.status(400).json({
        error: "La nueva contraseña debe ser diferente a la actual.",
      });
    }

    const user = await prisma.usuarios.findUnique({
      where: { id_usuario: Number(id_usuario) },
    });

    if (!user) {
      return res.status(404).json({ error: "Usuario no encontrado." });
    }

    const claveValida = await bcrypt.compare(String(claveActual), user.contrasena);
    if (!claveValida) {
      return res.status(400).json({ error: "La contraseña actual es incorrecta." });
    }

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(String(nuevaClave), salt);

    await prisma.usuarios.update({
      where: { id_usuario: user.id_usuario },
      data: {
        contrasena: hash,
      },
    });

    return res.json({ message: "Contraseña actualizada con éxito." });
  } catch (error) {
    console.error("Error en cambiarClavePropia:", error);
    return res.status(500).json({ error: "No se pudo actualizar la contraseña." });
  }
};

module.exports = {
  solicitarRecuperacion,
  invitarUsuario,
  restablecerConToken,
  verificarToken,
  registroPublico,
  confirmarRegistro,
  cambiarClavePropia,
};