CREATE TABLE IF NOT EXISTS catalogo_ciiu (
    codigo VARCHAR(10) PRIMARY KEY,
    grupo VARCHAR(10) NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    division_codigo VARCHAR(10) NOT NULL,
    division_nombre VARCHAR(255) NOT NULL,
    seccion_codigo VARCHAR(5) NOT NULL,
    seccion_nombre VARCHAR(255) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    INDEX idx_ciiu_seccion (seccion_codigo),
    INDEX idx_ciiu_division (division_codigo),
    INDEX idx_ciiu_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO catalogo_ciiu (codigo, grupo, nombre, division_codigo, division_nombre, seccion_codigo, seccion_nombre) VALUES
('0111', '011', 'Cultivo de cereales (excepto arroz), legumbres y semillas oleaginosas', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0113', '011', 'Cultivo de hortalizas y melones, raíces y tubérculos', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0121', '012', 'Cultivo de uva', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0122', '012', 'Cultivo de frutas tropicales y subtropicales', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0123', '012', 'Cultivo de cítricos', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0124', '012', 'Cultivo de frutas de pepita y de hueso', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0150', '015', 'Cultivo de productos agrícolas en combinación con la cría de animales (explotación mixta)', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0163', '016', 'Actividades poscosecha', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0164', '016', 'Tratamiento de semillas para propagación', '01', 'Agricultura, ganadería, caza y actividades de servicios conexas', 'A', 'Agricultura, ganadería, silvicultura y pesca'),
('0729', '072', 'Extracción de otros minerales metalíferos no ferrosos', '07', 'Extracción de minerales metalíferos', 'B', 'Explotación de minas y canteras'),
('1030', '103', 'Elaboración y conservación de frutas, legumbres y hortalizas', '10', 'Elaboración de productos alimenticios', 'C', 'Industrias manufactureras'),
('3510', '351', 'Generación, transmisión y distribución de energía eléctrica', '35', 'Suministro de electricidad, gas, vapor y aire acondicionado', 'D', 'Suministro de electricidad, gas, vapor y aire acondicionado'),
('4100', '410', 'Construcción de edificios', '41', 'Construcción de edificios', 'F', 'Construcción'),
('4923', '492', 'Transporte de carga por carretera', '49', 'Transporte por vía terrestre y transporte por tuberías', 'H', 'Transporte y almacenamiento'),
('6201', '620', 'Actividades de programación informática', '62', 'Programación informática, consultoría de informática y actividades conexas', 'J', 'Información y comunicaciones'),
('7110', '711', 'Actividades de arquitectura e ingeniería y actividades conexas de consultoría técnica', '71', 'Actividades de arquitectura e ingeniería; ensayos y análisis técnicos', 'M', 'Actividades profesionales, científicas y técnicas'),
('8530', '853', 'Enseñanza superior', '85', 'Enseñanza', 'P', 'Enseñanza'),
('8610', '861', 'Actividades de hospitales', '86', 'Actividades de atención de la salud humana', 'Q', 'Actividades de atención de la salud humana y de asistencia social')
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre);

CREATE TABLE IF NOT EXISTS catalogo_ubigeo (
    ubigeo VARCHAR(6) PRIMARY KEY,
    departamento VARCHAR(100) NOT NULL,
    provincia VARCHAR(100) NOT NULL,
    distrito VARCHAR(100) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    INDEX idx_ubigeo_dep (departamento),
    INDEX idx_ubigeo_prov (departamento, provincia)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO catalogo_ubigeo (ubigeo, departamento, provincia, distrito) VALUES
('110101', 'Ica', 'Ica', 'Ica'),
('110106', 'Ica', 'Ica', 'Parcona'),
('110111', 'Ica', 'Ica', 'Subtanjalla'),
('110112', 'Ica', 'Ica', 'Tate'),
('110201', 'Ica', 'Chincha', 'Chincha Alta'),
('110301', 'Ica', 'Nasca', 'Nasca'),
('110501', 'Ica', 'Pisco', 'Pisco'),
('150101', 'Lima', 'Lima', 'Lima'),
('150122', 'Lima', 'Lima', 'Miraflores'),
('150130', 'Lima', 'Lima', 'San Borja'),
('150131', 'Lima', 'Lima', 'San Isidro'),
('150140', 'Lima', 'Lima', 'Santiago de Surco'),
('150103', 'Lima', 'Lima', 'Ate'),
('150117', 'Lima', 'Lima', 'Los Olivos'),
('040101', 'Arequipa', 'Arequipa', 'Arequipa'),
('040104', 'Arequipa', 'Arequipa', 'Cerro Colorado'),
('040301', 'Arequipa', 'Caravelí', 'Caravelí'),
('040501', 'Arequipa', 'Caylloma', 'Chivay'),
('040511', 'Arequipa', 'Caylloma', 'Majes'),
('130101', 'La Libertad', 'Trujillo', 'Trujillo'),
('130104', 'La Libertad', 'Trujillo', 'Huanchaco'),
('200101', 'Piura', 'Piura', 'Piura'),
('200601', 'Piura', 'Sullana', 'Sullana'),
('140101', 'Lambayeque', 'Chiclayo', 'Chiclayo'),
('080101', 'Cusco', 'Cusco', 'Cusco')
ON DUPLICATE KEY UPDATE distrito = VALUES(distrito);

ALTER TABLE sede
  ADD COLUMN direccion VARCHAR(200) NULL AFTER distrito,
  ADD COLUMN es_principal BOOLEAN NOT NULL DEFAULT FALSE AFTER direccion;

ALTER TABLE alcance
  ADD COLUMN descripcion TEXT NULL AFTER nombre,
  ADD COLUMN activo BOOLEAN NOT NULL DEFAULT TRUE AFTER descripcion;

ALTER TABLE alcance_periodo
  ADD COLUMN estado VARCHAR(20) NOT NULL DEFAULT 'Activo' AFTER fecha_fin;

  ALTER TABLE solicitudes_contacto
  ADD COLUMN fecha_atencion DATETIME(3) NULL AFTER estado,
  ADD COLUMN atendido_por VARCHAR(120) NULL AFTER fecha_atencion;