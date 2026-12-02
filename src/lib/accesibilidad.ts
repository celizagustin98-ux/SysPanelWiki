import { useEffect, useState } from "react";

/**
 * Preferencias de accesibilidad de cada persona (se guardan en este navegador):
 * texto más grande, alto contraste y sin animaciones. Se aplican como clases en <html>.
 */
export type Accesibilidad = { texto: boolean; contraste: boolean; quieto: boolean };

const CLAVE = "nodara-accesibilidad";
const CLASES: Record<keyof Accesibilidad, string> = {
  texto: "a11y-texto",
  contraste: "a11y-contraste",
  quieto: "a11y-quieto",
};

/** Se ejecuta antes del primer pintado (en __root) para que no haya salto visual. */
export const ACCESIBILIDAD_BOOT = `try{var a=JSON.parse(localStorage.getItem("${CLAVE}")||"{}");${Object.entries(
  CLASES,
)
  .map(([k, c]) => `if(a.${k})document.documentElement.classList.add("${c}");`)
  .join("")}}catch(e){}`;

function leer(): Accesibilidad {
  try {
    return {
      texto: false,
      contraste: false,
      quieto: false,
      ...JSON.parse(localStorage.getItem(CLAVE) || "{}"),
    };
  } catch {
    return { texto: false, contraste: false, quieto: false };
  }
}

const avisos = new Set<(a: Accesibilidad) => void>();

export function useAccesibilidad() {
  const [a, setA] = useState<Accesibilidad>({ texto: false, contraste: false, quieto: false });
  useEffect(() => {
    setA(leer());
    avisos.add(setA);
    return () => {
      avisos.delete(setA);
    };
  }, []);
  const cambiar = (k: keyof Accesibilidad, v: boolean) => {
    const nuevo = { ...leer(), [k]: v };
    try {
      localStorage.setItem(CLAVE, JSON.stringify(nuevo));
    } catch {
      /* almacenamiento no disponible: se aplica igual en esta sesión */
    }
    document.documentElement.classList.toggle(CLASES[k], v);
    avisos.forEach((f) => f(nuevo));
  };
  return { a, cambiar };
}
