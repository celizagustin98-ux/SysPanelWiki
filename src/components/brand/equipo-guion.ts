/*
 * Lo que dice el equipo de la sala del ingreso y en qué anda según la hora. Para sumar un chiste alcanza con
 * agregarlo en la lista que corresponda.
 */

export type Momento = "noche" | "manana" | "trabajo" | "almuerzo" | "merienda" | "cierre";

/** En qué anda el equipo a cada hora (0 a 24). */
export function momentoDe(h: number): Momento {
  if (h < 6.5 || h >= 22) return "noche";
  if (h < 9) return "manana";
  if (h >= 12 && h < 13) return "almuerzo";
  if (h >= 16.5 && h < 17.5) return "merienda";
  if (h >= 20) return "cierre";
  return "trabajo";
}

const TRABAJO = [
  "¿Probaste reiniciar?",
  "El backup terminó bien",
  "Ping: 4 ms, un lujo",
  "¿Quién tocó este cable?",
  "Este disco ya pide cambio",
  "Todo en verde",
  "¿Alguien pidió un tóner?",
  "La red vuela hoy",
  "Ese ticket lo tomo yo",
  "Acá hace frío, eh",
  "Siempre es el DNS",
  "En mi máquina funciona",
  "No toques nada, que anda",
  "Lo arreglé y no sé cómo",
  "Este cable no va a ningún lado",
  "La impresora huele el miedo",
  "¿Está enchufado? Pregunto nomás",
  "No es un error, es una sorpresa",
  "Mañana lo documento",
  "¿Y si lo apagamos y nos vamos?",
  "Cerré 40 pestañas. Me siento liviano",
  "La clave no va en un papelito, eh",
  "Le hablo lindo y anda mejor",
];

export const SUELTAS: Record<Momento, string[]> = {
  trabajo: TRABAJO,
  manana: ["¡Buen día, equipo!", "Primero el café", "Sin café no hay sistema", "¿Ya es viernes?", "Cinco minutitos más…", "Arranco en modo ahorro", "Soñé que imprimía a la primera"],
  almuerzo: ["¡Qué rico!", "¿Queda otra porción?", "Provecho", "La última es mía", "Hoy no hay tickets con la boca llena", "¿Quién trajo el postre?", "La pizza no se escala, se come", "¿Me pasás la servilleta?"],
  merienda: ["¡Mate!", "¿Quién ceba?", "Está lavado ese mate", "Las facturas buenas, no las de pagar", "Gracias quiere decir que no tomo más"],
  cierre: ["Último backup y nos vamos", "Ya casi, ya casi", "Dejo todo ordenado", "¿Quién se queda de guardia?", "Hoy no se rompió nada. Sospechoso"],
  noche: ["Shh, que duermen", "Qué tranquila la noche", "Turno noche, presente", "No me duermo, descanso los ojos", "Todo en verde, y yo en vela", "El rack 6 ronca más que ellos"],
};

/** Lo que murmuran los que duermen. */
export const SUENIOS = ["Zzz… reiniciar… zzz", "No… el tóner no…", "Zzz… doble clic… zzz", "Cinco minutos más…", "Zzz… cerrá el ticket…"];

/** Charlas: cada renglón es quién habla (0 o 1) y qué dice. */
type Charla = [0 | 1, string][];
export const CHARLAS: Partial<Record<Momento, Charla[]>> & { trabajo: Charla[] } = {
  trabajo: [
    [[0, "¿Qué hiciste?"], [1, "Nada"], [0, "¿Nada nada?"], [1, "Bueno… toqué algo"]],
    [[0, "No anda internet"], [1, "¿Y cómo me escribiste?"], [0, "Ah, cierto"]],
    [[0, "Actualizando… 99 %"], [0, "Todavía 99 %"], [1, "Yo que vos traigo un sillón"]],
    [[0, "¿Para qué es este cable?"], [1, "No lo saques"], [0, "Ya lo saqué"], [1, "¡Volvelo a poner!"]],
    [[0, "Me pide una clave segura"], [1, "Poné una larga"], [0, "¿«larga» en minúscula?"]],
    [[0, "Es urgente, urgentísimo"], [1, "¿Qué pasó?"], [0, "El mouse no tiene pilas"]],
    [[0, "¿Hiciste el backup?"], [1, "Sí. ¿Y vos?"], [0, "Pensé que lo hacías vos"], [1, "…"]],
    [[0, "¿Reiniciaste?"], [1, "Sí"], [0, "¿De verdad?"], [1, "No"]],
    [[0, "La impresora dice «atasco»"], [1, "¿Hay papel atascado?"], [0, "No. Lo dice de mala"]],
    [[0, "Hay 10 tipos de personas"], [1, "¿Cuáles?"], [0, "Las que saben binario y las que no"]],
    [[0, "Encontré el error"], [1, "¡Bien! ¿Cuál era?"], [0, "Lo escribí yo el martes"]],
    [[0, "¿Cuánto falta?"], [1, "Cinco minutos"], [0, "Eso dijiste ayer"]],
  ],
  manana: [
    [[0, "Buen día"], [1, "Eso lo decidimos después del café"]],
    [[0, "¿Dormiste bien?"], [1, "Me puse en modo suspensión"]],
  ],
  almuerzo: [
    [[0, "¿Esa empanada es tuya?"], [1, "Era"]],
    [[0, "¿De qué es la pizza?"], [1, "De alguien de Compras"], [0, "Más rica todavía"]],
    [[0, "Suena el teléfono"], [1, "Es la hora de comer"], [0, "¿Qué teléfono?"]],
    [[0, "¿Pagamos a medias?"], [1, "Abrí un ticket"]],
    [[0, "Arranco la dieta"], [1, "¿Cuándo?"], [0, "En la próxima versión"]],
  ],
  merienda: [
    [[0, "¿Dulce o amargo?"], [1, "Amargo, como los lunes"]],
    [[0, "Te tocaba cebar a vos"], [1, "No figura en el ticket"]],
  ],
  cierre: [
    [[0, "¿Apagaste todo?"], [1, "¡Los servidores no se apagan!"], [0, "Uh…"]],
    [[0, "¿Mañana venís?"], [1, "Si arranco, sí"]],
  ],
};

export const LLAMADO: Record<Momento, string> = {
  noche: "A dormir, que mañana hay tickets",
  manana: "¡Arriba, equipo!",
  trabajo: "¡A laburar!",
  almuerzo: "¡A comer!",
  merienda: "¡Mate para todos!",
  cierre: "Ordenamos y cerramos",
};

/** Si quien entra se toma su tiempo. */
export const ESPERA = ["¿Entrás o mirás nomás?", "Pasá, no mordemos", "Tranqui, tenemos todo el día", "¿Te olvidaste la clave?"];

export const TOQUES: Partial<Record<Momento, string[]>> & { trabajo: string[] } = {
  trabajo: ["¡Hola!", "¿Todo bien?", "Estoy trabajando, eh", "¿Me traés un mate?", "¡Pasá, pasá!", "¿Ticket cargaste?", "Decime que no es la impresora"],
  almuerzo: ["¡Estoy comiendo!", "Con la boca llena no", "¿Querés una porción?", "Volvé a la una"],
  noche: ["¡No dormía! Monitoreaba", "¿Eh? ¿Se cayó algo?", "Era el sueño más lindo…", "¿Ya es de día?"],
};
export const COSQUILLAS = ["¡Me hacés cosquillas!", "¡Basta, jaja!", "Le voy a avisar a Seguridad", "¡Ese clic era gratis!"];

export const RESPUESTAS = {
  error: ["Uh, esa clave no es", "Fijate el Bloq Mayús", "Probá de nuevo", "Casi, casi", "¿Seguro que es esa?"],
  errorNoche: ["¡Nos despertaste!", "Shh… esa no es", "Medio dormido, ¿no?"],
  listo: ["¡Adelante!", "¡Buen turno!", "¡Llegó el refuerzo!", "¡Esa es la clave!"],
  caido: ["El servidor no responde", "Ya lo estamos mirando", "Yo no toqué nada", "Tranqui, respirá"],
  clave: ["No miramos, eh", "Ojos cerrados", "Yo no vi nada"],
};

/** Frases de fechas: los viernes, los lunes y las fiestas. */
export function delDia(d: Date): string[] {
  const m = d.getMonth() + 1;
  const dia = d.getDate();
  if ((m === 12 && dia === 31) || (m === 1 && dia === 1)) return ["¡Feliz año!", "Brindo por cero tickets", "Año nuevo, mismos cables"];
  if (m === 12 && dia >= 20) return ["¡Felices fiestas!", "Pedí un switch de regalo"];
  if (d.getDay() === 5) return ["Es viernes: no se toca nada", "Viernes, mi versión favorita"];
  if (d.getDay() === 1) return ["Lunes detectado", "¿Se puede reiniciar el lunes?"];
  return [];
}
