/** Las fotos de perfil solo pueden venir de donde Google guarda las de sus cuentas. Lo mismo piden las reglas. */
const FOTO_DE_GOOGLE = /^https:\/\/lh[3-6]\.googleusercontent\.com\//;

export const fotoPermitida = (url: unknown): url is string => typeof url === 'string' && url.length <= 2000 && FOTO_DE_GOOGLE.test(url);

/** La foto de un perfil, o `null` si es vieja y de otro sitio: ahí la pantalla muestra la inicial. */
export const fotoVisible = (url: unknown): string | null => (fotoPermitida(url) ? url : null);
