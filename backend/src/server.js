
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const authRoutes = require("./routes/auth.routes");
const dashboardRoutes = require("./routes/dashboard.routes");
const capacitacionRoutes = require("./routes/capacitacion.routes");
const trabajadorRoutes = require("./routes/trabajador.routes");
const empresaRoutes = require("./routes/empresa.routes");
const uploadRoutes = require("./routes/upload.routes");
const gestionRoutes = require("./routes/gestion.routes");
const usuarioRoutes = require("./routes/usuario.routes");
const evaluacionRoutes = require("./routes/evaluacion.routes");
const contactoRoutes = require("./routes/contacto.routes");
const notificacionRoutes = require("./routes/notificacion.routes");
const catalogoRoutes = require("./routes/catalogo.routes");
const configuracionRoutes = require("./routes/configuracion.routes");

const cookieParser = require("cookie-parser");
const logger = require("./utils/logger");

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(cookieParser());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

app.use((req, res, next) => {
  logger.http(`${req.method} ${req.url}`);
  next();
});

app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/capacitaciones", capacitacionRoutes);
app.use("/api/trabajadores", trabajadorRoutes);
app.use("/api/empresa", empresaRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/gestion", gestionRoutes);
app.use("/api/usuarios", usuarioRoutes);
app.use("/api/evaluaciones", evaluacionRoutes);
app.use("/api/contacto", contactoRoutes);
app.use("/api/notificaciones", notificacionRoutes);
app.use("/api/catalogos", catalogoRoutes);
app.use("/api/configuracion", configuracionRoutes);

app.get("/", (req, res) => {
  res.send("API SST Funcionando");
});

app.use("/api/superadmin", require("./routes/superadmin.routes"));

console.log("DATABASE_URL:", process.env.DATABASE_URL ? "OK" : "NO EXISTE");

const PORT = process.env.PORT || 4000;
app.listen(PORT, "0.0.0.0", () => {
  console.log("----------------------");
  console.log(`Servidor corriendo en puerto ${PORT}`);
  console.log("----------------------");
});