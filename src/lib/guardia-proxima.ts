/** Cómo se muestra una guardia propia en el inicio: qué día, en qué horario y cuánto falta. */
export type GuardiaDescrita = {
  enCurso: boolean;
  /** "Hoy", "Mañana" o "Jueves 19/12". */
  dia: string;
  /** "Sábado 19/12" (siempre la fecha, aunque sea hoy o mañana). */
  fecha: string;
  /** "20:00 a 08:00". */
  horario: string;
  /** "Ahora", "Esta noche", "Mañana", "En 3 días". */
  falta: string;
  /** Días hasta que empieza (0 = hoy). */
  dias: number;
};

const hora = (d: Date) => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
const inicioDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function describirGuardia(desde: string | Date, hasta: string | Date, ahora = new Date()): GuardiaDescrita {
  const d = new Date(desde);
  const h = new Date(hasta);
  const enCurso = d <= ahora && ahora < h;
  const dias = Math.round((inicioDia(d) - inicioDia(ahora)) / 86_400_000);
  const nombreDia = `${d.toLocaleDateString("es-AR", { weekday: "long" })} ${d.getDate()}/${d.getMonth() + 1}`;
  const fecha = nombreDia.charAt(0).toUpperCase() + nombreDia.slice(1);
  const dia = dias === 0 ? "Hoy" : dias === 1 ? "Mañana" : fecha;
  const nocturna = d.getHours() >= 18;
  const falta = enCurso
    ? "Ahora"
    : dias <= 0
      ? nocturna
        ? "Esta noche"
        : "Hoy"
      : dias === 1
        ? "Mañana"
        : `En ${dias} días`;
  return { enCurso, dia, fecha, horario: `${hora(d)} a ${hora(h)}`, falta, dias: Math.max(0, dias) };
}
