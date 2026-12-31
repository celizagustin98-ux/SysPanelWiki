import { memo, useEffect, useRef, type RefObject } from "react";
import type { EstadoSala } from "@/components/brand/SalaServidores";
import { AURICULARES, Escalera, Gato, LENTES, Mesa, Persona, type Look } from "@/components/brand/equipo-dibujos";
import type { Momento } from "@/components/brand/equipo-guion";
import { montarEquipo, type Ambiente, type Puesto } from "@/components/brand/equipo-motor";
import { quieto } from "@/lib/movimiento";
import { cn } from "@/lib/utils";

/*
 * El equipo que trabaja en la sala del ingreso. Acá está quién es quién y las cosas de la escena; qué hacen lo
 * decide equipo-motor.ts y qué dicen, equipo-guion.ts. Es decorativo (la escena entera va con aria-hidden).
 */

/** `min` y `max`: tramo que recorre, en fracción del ancho. `piso`: altura sobre el borde, en fracción de la sala. */
const EQUIPO: (Look & Puesto & { chico?: boolean })[] = [
  { piel: "#f3cdaa", pelo: "#6d7484", ropa: "#8c67e0", peinado: 3, min: 0.36, max: 0.36, piso: 0.06, escalera: true },
  { piel: "#f0c39c", pelo: "#4a2f1f", ropa: "#3f7be8", peinado: 0, extra: LENTES, min: 0.05, max: 0.3, piso: 0.06, cama: 0.16, chico: true },
  { piel: "#8a5636", pelo: "#17110e", ropa: "#f2b63c", peinado: 4, extra: AURICULARES, min: 0.42, max: 0.64, piso: 0.07, cama: 0.82 },
  { piel: "#e3ac80", pelo: "#a5532a", ropa: "#2bb58a", peinado: 2, min: 0.68, max: 0.95, piso: 0.05, guardia: true, chico: true },
  { piel: "#b97b50", pelo: "#1c1511", ropa: "#ff8b5c", peinado: 1, min: 0.16, max: 0.56, piso: 0.03, cama: 0.55 },
];

export const Cuadrilla = memo(function Cuadrilla({ estado, momento, ambiente }: { estado: EstadoSala; momento: Momento; ambiente: RefObject<Ambiente> }) {
  const raiz = useRef<HTMLDivElement>(null);
  const equipo = useRef<ReturnType<typeof montarEquipo> | null>(null);
  const inicio = useRef({ estado, momento });
  inicio.current = { estado, momento };

  useEffect(() => {
    if (!raiz.current) return;
    const suceso = new URLSearchParams(window.location.search).get("suceso");
    const e = montarEquipo(raiz.current, EQUIPO, ambiente.current, { ...inicio.current, calma: quieto(), suceso });
    equipo.current = e;
    return () => {
      equipo.current = null;
      e.fin();
    };
  }, [ambiente]);
  useEffect(() => equipo.current?.cambiarMomento(momento), [momento]);
  useEffect(() => equipo.current?.cambiarEstado(estado), [estado]);

  return (
    <div ref={raiz} className="equipo pointer-events-none absolute inset-x-0 bottom-0 h-(--sala)">
      <div data-cosa="humo" className="cosa humo">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div data-cosa="escalera" className="absolute bottom-0 left-0 max-lg:hidden">
        <Escalera />
      </div>
      {EQUIPO.map((l, i) => (
        <div key={i} data-tec={i} className={cn("absolute bottom-0 left-0", !l.chico && "max-lg:hidden")}>
          <svg viewBox="0 0 80 140" className="tec-cuerpo pointer-events-none overflow-visible">
            <g transform="translate(40 136)">
              <g
                className="tec pointer-events-auto cursor-pointer"
                data-pose="trabaja"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  equipo.current?.tocar(i);
                }}
              >
                <Persona {...l} />
              </g>
            </g>
          </svg>
        </div>
      ))}
      <div data-cosa="charco" className="cosa charco" />
      <div data-cosa="espuma" className="cosa espuma">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div data-cosa="mesa" className="cosa-mesa">
        <Mesa />
      </div>
      <div
        data-cosa="gato"
        hidden
        className="pointer-events-auto absolute bottom-0 left-0 cursor-pointer"
        onPointerDown={(e) => {
          e.stopPropagation();
          equipo.current?.tocarGato();
        }}
      >
        <Gato />
      </div>
      <div data-cosa="avion" className="cosa avion">
        <svg viewBox="0 0 34 20">
          <path d="M0 2l34 8L8 18l3-7z" fill="#f7fafd" />
          <path d="M34 10L11 11l-3 7z" fill="#b9c8dd" />
        </svg>
      </div>
      <div data-cosa="notas" className="cosa notas">
        <i>♪</i>
        <i>♫</i>
        <i>♪</i>
        <i>♬</i>
        <i>♫</i>
      </div>
      {EQUIPO.map((_, i) => (
        <div key={i} data-globo={i} hidden className="absolute left-0 top-0 w-max">
          <div className="tec-globo">&nbsp;</div>
        </div>
      ))}
    </div>
  );
});
