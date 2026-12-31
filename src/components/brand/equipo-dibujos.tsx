import type { ReactNode } from "react";

/* Dibujos del equipo de la sala del ingreso. Las poses las mueve el CSS (`.tec` en styles.css). */

export type Look = { piel: string; pelo: string; ropa: string; peinado: number; extra?: ReactNode };

const TINTA = "#141c2c";
export const LENTES = (
  <g fill="none" stroke={TINTA} strokeWidth="1.5">
    <circle cx="-2" cy="-97" r="5" />
    <circle cx="9" cy="-97" r="5" />
  </g>
);
export const AURICULARES = (
  <>
    <path d="M-15-98a15 15 0 0130 0" fill="none" stroke="#e8eef8" strokeWidth="3" />
    <rect x="-18" y="-102" width="7" height="12" rx="3" fill="#ff8b5c" />
    <path d="M-13-91q6 7 14 5" stroke="#e8eef8" strokeWidth="1.6" fill="none" />
  </>
);

export function Persona({ piel, pelo, ropa, peinado, extra }: Look) {
  const brazo = (lado: "a" | "b", mano?: ReactNode) => {
    const x = lado === "a" ? -11 : 11;
    return (
      <g className={`tec-brazo-${lado}`}>
        {mano}
        <path d={`M${x}-76V-54`} stroke={ropa} strokeWidth="9" strokeLinecap="round" />
        <path d={`M${x}-54v5`} stroke={piel} strokeWidth="8" strokeLinecap="round" />
      </g>
    );
  };
  const pierna = (lado: "a" | "b") => (
    <g className={`tec-pierna-${lado}`}>
      <path d={`M${lado === "a" ? -6 : 6}-44V-7`} stroke="#27324a" strokeWidth="11" strokeLinecap="round" />
      <path d={`M${lado === "a" ? -8 : 4}-3h9`} stroke="#f0f4fa" strokeWidth="7" strokeLinecap="round" />
    </g>
  );
  return (
    <>
      <ellipse className="tec-sombra" cy="1" rx="22" ry="4" opacity=".28" />
      <g className="tec-cama">
        <rect x="-124" y="-10" width="132" height="10" rx="5" fill="#8ea2bf" />
        <rect x="-122" y="-22" width="36" height="16" rx="7" fill="#f3f7fb" />
      </g>
      <g className="tec-silla" stroke="#0a1226" strokeLinecap="round">
        <path d="M0-34V-10M-16-6h32" strokeWidth="5" />
        <path d="M-19-82V-44" strokeWidth="9" stroke="#e8593f" />
        <path d="M-16-38h34" strokeWidth="10" stroke="#e8593f" />
        <circle cx="-15" cy="-2" r="3" />
        <circle cx="15" cy="-2" r="3" />
      </g>
      <g className="tec-todo">
        {pierna("a")}
        {pierna("b")}
        <g className="tec-torso">
          {brazo("a")}
          <rect x="-15" y="-85" width="30" height="46" rx="11" fill={ropa} />
          <path d="M-5-84l5 22 5-22" fill="none" stroke="#f0f4fa" strokeWidth="1.6" />
          <rect x="-4" y="-63" width="8" height="10" rx="1.5" fill="#f7fafd" />
          <circle cy="-98" r="15" fill={piel} />
          <Pelo tipo={peinado} color={pelo} />
          <g className="tec-ojos" fill={TINTA}>
            <circle cx="-2" cy="-97" r="2" />
            <circle cx="8" cy="-97" r="2" />
          </g>
          <path className="tec-boca" d="M0-90q4 3 7 0" stroke={TINTA} strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <ellipse className="tec-grito" cx="4" cy="-89" rx="3" ry="4" fill={TINTA} />
          {extra}
          <g className="tec-lampazo" strokeLinecap="round">
            <path d="M12-66L34-4" stroke="#e0a03c" strokeWidth="4" />
            <path d="M24-1h22" stroke="#e8eef8" strokeWidth="9" />
          </g>
          {brazo(
            "b",
            <>
              <g className="tec-taza">
                <rect x="6" y="-52" width="11" height="12" rx="2.5" fill="#f7fafd" />
                <path d="M17-49q5 0 5 3.5T17-42" fill="none" stroke="#f7fafd" strokeWidth="2" />
                <path d="M9-55q-2-3 0-6M14-55q-2-3 0-6" fill="none" stroke="#f7fafd" strokeWidth="1.4" opacity=".7" />
              </g>
              <g className="tec-mate">
                <path d="M13-52L19-66" stroke="#d5deea" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M5-54h12q3 13-6 14-9-1-6-14z" fill="#7a4a26" />
                <path d="M5-54h12" stroke="#5fa15a" strokeWidth="3" strokeLinecap="round" />
              </g>
              <g className="tec-pizza">
                <path d="M8-55v16l21-8z" fill="#ffd05c" />
                <path d="M8-56v18" stroke="#c9803a" strokeWidth="4" strokeLinecap="round" />
                <circle cx="14" cy="-49" r="2" fill="#d8432f" />
                <circle cx="19" cy="-46" r="1.7" fill="#d8432f" />
              </g>
              <g className="tec-matafuego">
                <rect x="3" y="-46" width="15" height="30" rx="6" fill="#e23b32" />
                <rect x="7" y="-51" width="7" height="6" fill="#141c2c" />
                <path d="M11-17v9" stroke="#141c2c" strokeWidth="4" strokeLinecap="round" />
              </g>
            </>,
          )}
        </g>
      </g>
      <path className="tec-frazada" d="M-82-30q40-12 82 2 8 3 8 14v14h-90z" fill={ropa} />
      <g className="tec-zzz" fill="#f7fafd" fontWeight="800" fontFamily="Inter, sans-serif">
        <text x="-92" y="-40" fontSize="15">z</text>
        <text x="-80" y="-52" fontSize="19">z</text>
        <text x="-66" y="-68" fontSize="24">z</text>
      </g>
    </>
  );
}

function Pelo({ tipo, color }: { tipo: number; color: string }) {
  if (tipo === 0) return <path d="M-16-99a16 16 0 0132 0q-3-8-10-9-12 3-22 9z" fill={color} />;
  if (tipo === 1) return <path d="M-17-98q-2-19 17-19t17 19v18q-5 3-6 0v-16q-10-1-14-7-3 6-8 8v16q-4 3-6-1z" fill={color} />;
  if (tipo === 2)
    return (
      <g fill={color}>
        <circle cy="-117" r="7" />
        <path d="M-16-98a16 16 0 0132 0q-6-9-16-9t-16 9z" />
      </g>
    );
  if (tipo === 3) return <path d="M-14-94q0 16 14 17 14-1 14-17-3 7-8 7-6-3-12 0-6 0-8-7z" fill={color} />;
  return (
    <g fill={color}>
      {[[-12, -106], [-5, -112], [5, -112], [12, -106], [-16, -98], [16, -98]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="7" />
      ))}
    </g>
  );
}

export function Gato() {
  return (
    <svg viewBox="0 0 70 44" className="gato-cuerpo overflow-visible">
      <g className="gato-parado" fill="#e58b3a">
        <path className="gato-cola" d="M12 24Q0 20 5 6" fill="none" stroke="#e58b3a" strokeWidth="5" strokeLinecap="round" />
        <path className="gato-pata-a" d="M18 28v13M46 28v13" stroke="#e58b3a" strokeWidth="5" strokeLinecap="round" />
        <path className="gato-pata-b" d="M25 28v13M40 28v13" stroke="#c8722a" strokeWidth="5" strokeLinecap="round" />
        <rect x="11" y="17" width="42" height="17" rx="8.5" />
        <path d="M22 17v8M30 17v9M38 17v8" stroke="#c8722a" strokeWidth="3" strokeLinecap="round" />
        <path d="M46 10l1-10 7 6 7-6 1 10z" />
        <circle cx="54" cy="14" r="10" />
        <circle cx="52" cy="13" r="1.6" fill="#141c2c" />
        <circle cx="59" cy="13" r="1.6" fill="#141c2c" />
        <path d="M54 18l2 1.6 2-1.6" stroke="#141c2c" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>
      <g className="gato-dormido" fill="#e58b3a">
        <ellipse cx="34" cy="33" rx="23" ry="11" />
        <path d="M20 26v7M28 23v8M36 23v8" stroke="#c8722a" strokeWidth="3" strokeLinecap="round" />
        <path d="M42 25l0-8 6 4 6-4 1 8z" />
        <circle cx="49" cy="30" r="9" />
        <path d="M44 31h4M51 31h4" stroke="#141c2c" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M14 38q16 8 34 2" fill="none" stroke="#c8722a" strokeWidth="5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Escalera() {
  return (
    <svg viewBox="-32 -198 68 202" className="escalera-cuerpo" stroke="#e0a03c" strokeWidth="5" strokeLinecap="round">
      <path d="M-26 0L-8-192M30 0L12-192" />
      <path d="M-23-32h50M-19-64h43M-16-96h37M-13-126h31M-10-156h25" strokeWidth="4" />
    </svg>
  );
}

/** La mesa del almuerzo: tapa a los que comen de la cintura para abajo. */
export function Mesa() {
  return (
    <div className="mesa">
      <div className="mesa-comida">
        <svg viewBox="0 0 64 26"><ellipse cx="32" cy="20" rx="31" ry="6" fill="#dfe7f2" /><ellipse cx="32" cy="17" rx="26" ry="5.5" fill="#c9803a" /><ellipse cx="32" cy="16" rx="23" ry="4.3" fill="#ffd05c" /><circle cx="22" cy="16" r="2" fill="#d8432f" /><circle cx="34" cy="14.5" r="2" fill="#d8432f" /><circle cx="43" cy="17" r="2" fill="#d8432f" /></svg>
        <svg viewBox="0 0 24 44"><path d="M8 2h8v8q6 5 6 12v20H2V22q0-7 6-12z" fill="#5b2a1c" /><rect x="7" y="0" width="10" height="5" rx="1.5" fill="#e23b32" /><rect x="2" y="23" width="20" height="10" fill="#e23b32" /></svg>
        <svg viewBox="0 0 64 26"><ellipse cx="32" cy="21" rx="30" ry="5" fill="#dfe7f2" /><path d="M8 20q3-13 20-11 6 4 4 11zM30 20q3-13 20-11 6 4 4 11z" fill="#e0a45a" /><path d="M10 19q4-9 17-8M32 19q4-9 17-8" fill="none" stroke="#b97832" strokeWidth="2" strokeDasharray="2 2" /></svg>
        <svg viewBox="0 0 24 44" className="max-lg:hidden"><path d="M4 18h16l-2 26H6z" fill="#a9d4f5" opacity=".85" /><path d="M5 27h14l-1.5 16h-11z" fill="#ff9d3b" /></svg>
        <svg viewBox="0 0 64 26" className="max-lg:hidden"><ellipse cx="32" cy="20" rx="31" ry="6" fill="#dfe7f2" /><ellipse cx="32" cy="17" rx="26" ry="5.5" fill="#c9803a" /><path d="M6 17a26 5.5 0 0126-5.500V16z" fill="#dfe7f2" /><path d="M32 16v-4q22 0 23 4 0 4-23 4.3-18 0-22-3z" fill="#ffd05c" /><circle cx="42" cy="16" r="2" fill="#d8432f" /></svg>
      </div>
      <div className="mesa-tabla" />
      <div className="mesa-mantel" />
    </div>
  );
}
