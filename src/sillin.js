// Estimación del ajuste de altura de sillín a partir de los datos del ciclista.
//
// 1) Con la ESTATURA: se estiman muslo y pierna con proporciones
//    antropométricas (Dempster / Winter 2009: muslo ≈ 0,245·H, pierna ≈ 0,246·H)
//    y, con el ángulo de rodilla medido en la extensión máxima, se calcula
//    cuánto debe cambiar la distancia cadera-tobillo para llevar la rodilla
//    al centro del rango recomendado. Ese cambio ≈ cuánto subir/bajar el sillín
//    (en el punto bajo, la línea cadera-tobillo va casi paralela al tubo de sillín).
// 2) Con la ENTREPIERNA (opcional): altura de referencia LeMond =
//    entrepierna × 0,883 (centro del eje pedalier → parte superior del sillín,
//    pensada para bielas de 170 mm) y Hamley = 109 % de la entrepierna
//    (superficie del pedal → sillín). Son puntos de partida estáticos; la
//    medición dinámica de la rodilla tiene prioridad.

import { TOLERANCIA_VERDE } from "./config.js";

const MUSLO = 0.245, PIERNA = 0.246;
const rad = (g) => (g * Math.PI) / 180;

function distCaderaTobillo(H, anguloRodilla) {
  const a = MUSLO * H, b = PIERNA * H;
  return Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(rad(anguloRodilla)));
}

/**
 * ciclista: { altura_cm, entrepierna_cm?, sillin_actual_mm?, biela_mm? }
 * rodilla: valor medido (ángulo interior en extensión máx.), rango: [min,max]
 */
export function estimarSillin(ciclista, rodilla, rango) {
  const H = Number(ciclista?.altura_cm) * 10; // mm
  if (!(H > 1000 && H < 2300) || rodilla == null || !rango) return null;

  const objetivo = (rango[0] + rango[1]) / 2;
  const actual = distCaderaTobillo(H, rodilla);
  const meta = distCaderaTobillo(H, objetivo);
  const deltaMm = Math.round(meta - actual); // + subir, - bajar
  // Misma tolerancia de medición que el semáforo: si la rodilla sale en
  // verde, no se sugiere mover el sillín.
  const dentro = rodilla >= rango[0] - TOLERANCIA_VERDE && rodilla <= rango[1] + TOLERANCIA_VERDE;

  const r = {
    altura_cm: Number(ciclista.altura_cm),
    angulo_medido: Math.round(rodilla * 10) / 10,
    angulo_objetivo: objetivo,
    flexion_medida: Math.round((180 - rodilla) * 10) / 10,
    flexion_objetivo: 180 - objetivo,
    ajuste_mm: dentro ? 0 : deltaMm,
    // Un ajuste > 40 mm casi siempre es una toma mala (lado equivocado,
    // cámara no perpendicular, pierna tapada), no un sillín tan mal puesto.
    revisar_toma: !dentro && Math.abs(deltaMm) > 40,
    ajuste_sin_redondeo_mm: deltaMm,
    dentro_de_rango: dentro,
    muslo_estimado_mm: Math.round(MUSLO * H),
    pierna_estimada_mm: Math.round(PIERNA * H),
  };

  const E = Number(ciclista.entrepierna_cm) * 10;
  if (E > 500 && E < 1200) {
    const biela = Number(ciclista.biela_mm) || 170;
    r.entrepierna_cm = Number(ciclista.entrepierna_cm);
    r.lemond_mm = Math.round(E * 0.883);
    // Bielas más largas bajan el punto muerto inferior: se compensa 1:1 (práctica común)
    r.lemond_corregido_biela_mm = Math.round(E * 0.883 - (biela - 170));
    r.hamley_pedal_mm = Math.round(E * 1.09);
    r.biela_mm = biela;
    const S = Number(ciclista.sillin_actual_mm);
    if (S > 400 && S < 1100) {
      r.sillin_actual_mm = S;
      r.diferencia_lemond_mm = Math.round(S - r.lemond_corregido_biela_mm);
      r.sillin_sugerido_mm = Math.round(S + r.ajuste_mm);
    }
  }
  return r;
}

export function textoSillin(s) {
  if (!s) return "";
  const partes = [];
  if (s.revisar_toma) {
    partes.push(`La rodilla llega a ${s.flexion_medida}° de flexión, muy lejos del rango (~${s.flexion_objetivo}°). Un cambio así (${Math.abs(s.ajuste_mm)} mm) casi siempre indica una toma con problemas: revisa que la cámara esté de perfil y perpendicular, que el "lado filmado" sea el correcto y que la pierna se vea entera. No muevas el sillín con este resultado; vuelve a filmar.`);
  } else if (s.dentro_de_rango) {
    partes.push(`La rodilla llega a ${s.flexion_medida}° de flexión en su extensión máxima: dentro del rango. La altura del sillín está bien.`);
  } else {
    const verbo = s.ajuste_mm > 0 ? "Subir" : "Bajar";
    partes.push(`${verbo} el sillín ≈ ${Math.abs(s.ajuste_mm)} mm para pasar de ${s.flexion_medida}° a ~${s.flexion_objetivo}° de flexión de rodilla (estimado con una estatura de ${s.altura_cm} cm).`);
    partes.push("Haz cambios de 3-5 mm por vez y vuelve a filmar.");
  }
  if (s.lemond_mm) {
    partes.push(`Referencia LeMond (entrepierna ${s.entrepierna_cm} cm × 0,883): ${s.lemond_corregido_biela_mm} mm desde el centro del eje pedalier a la parte superior del sillín (biela ${s.biela_mm} mm).`);
    if (s.sillin_actual_mm) {
      const d = s.diferencia_lemond_mm;
      partes.push(`Tu sillín actual: ${s.sillin_actual_mm} mm (${d === 0 ? "igual a" : `${Math.abs(d)} mm ${d > 0 ? "por encima" : "por debajo"} de`} la referencia LeMond). Sugerido según el video: ${s.sillin_sugerido_mm} mm.`);
    }
  }
  return partes.join(" ");
}
