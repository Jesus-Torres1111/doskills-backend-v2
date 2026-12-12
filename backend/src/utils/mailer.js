const { BrevoClient } = require('@getbrevo/brevo');

const getBrevoApiKey = () => process.env.API_BREVO || process.env.SMTP_PASS;

const sendEmailConPlantilla = async (to, templateId, params) => {
    try {
        const client = new BrevoClient({
            apiKey: getBrevoApiKey(),
        });

        await client.transactionalEmails.sendTransacEmail({
            to: [{ email: to }],
            templateId,
            params,
        });

        console.log(`[Brevo] Plantilla #${templateId} enviada correctamente a ${to}`);
        return true;
    } catch (error) {
        console.error('[Brevo] Error al enviar plantilla:', error.message);
        return false;
    }
};

const sendEmailManual = async (to, subject, html, replyTo = null) => {
    try {
        const client = new BrevoClient({
            apiKey: getBrevoApiKey(),
        });

        const payload = {
            to: [{ email: to }],
            subject,
            htmlContent: html,
            sender: {
                name: process.env.SMTP_FROM_NAME || 'DoSkills',
                email: process.env.SMTP_FROM,
            },
        };

        if (replyTo) {
            payload.replyTo = { email: replyTo };
        }

        await client.transactionalEmails.sendTransacEmail(payload);

        console.log(`[Brevo] Correo enviado correctamente a ${to}`);
        return true;
    } catch (error) {
        console.error('[Brevo] Error al enviar correo:', error.message);
        return false;
    }
};

module.exports = { sendEmailConPlantilla, sendEmailManual };