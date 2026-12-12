
const { storage } = require("../config/firebase");
const sharp = require("sharp");


const uploadFromBuffer = (
  buffer,
  folder = "sistema_capacitaciones/otros",
  originalName = "archivo.webp",
) => {
  return new Promise(async (resolve, reject) => {
    try {
      const webpBuffer = await sharp(buffer).webp({ quality: 80 }).toBuffer();

      const nombreBase = originalName.split(".")[0] || "img";
      const fileName = `${Date.now()}_${nombreBase}.webp`;
      const filePath = `${folder}/${fileName}`;
      const fileRef = storage.file(filePath);

      await fileRef.save(webpBuffer, {
        metadata: { contentType: "image/webp" },
      });

      const [url] = await fileRef.getSignedUrl({
        action: "read",
        expires: "01-01-2100",
      });

      resolve({ secure_url: url, public_id: filePath });
    } catch (error) {
      console.error("Error en uploadFromBuffer:", error);
      reject(error);
    }
  });
};

const uploadFromBase64 = async (base64, folder = "firmas_trabajadores") => {
  try {
    const base64Data = base64.replace(/^data:image\/\w+;base64,/, "");
    const bufferOriginal = Buffer.from(base64Data, "base64");

    const webpBuffer = await sharp(bufferOriginal)
      .webp({ quality: 80, alphaQuality: 100 }) 
      .toBuffer();

    const fileName = `${Date.now()}_firma.webp`;
    const filePath = `${folder}/${fileName}`;
    const fileRef = storage.file(filePath);

    await fileRef.save(webpBuffer, {
      metadata: { contentType: "image/webp" },
    });

    const [url] = await fileRef.getSignedUrl({
      action: "read",
      expires: "01-01-2100",
    });

    return { secure_url: url, public_id: filePath };
  } catch (error) {
    console.error("Error en uploadFromBase64:", error);
    throw error;
  }
};

module.exports = { uploadFromBuffer, uploadFromBase64 };
