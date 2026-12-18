import { describe, expect, it } from "vitest";
import { describirGuardia } from "@/lib/guardia-proxima";

const ahora = new Date(2026, 11, 18, 10, 0); // jueves 18/12 10:00

describe("describirGuardia", () => {
  it("guardia de esta noche", () => {
    const d = describirGuardia(new Date(2026, 11, 18, 20, 0), new Date(2026, 11, 19, 8, 0), ahora);
    expect(d).toMatchObject({ enCurso: false, dia: "Hoy", falta: "Esta noche", dias: 0, horario: "20:00 a 08:00" });
  });

  it("guardia de mañana", () => {
    const d = describirGuardia(new Date(2026, 11, 19, 20, 0), new Date(2026, 11, 20, 8, 0), ahora);
    expect(d).toMatchObject({ dia: "Mañana", falta: "Mañana", dias: 1 });
  });

  it("guardia en varios días muestra el día de la semana", () => {
    const d = describirGuardia(new Date(2026, 11, 22, 20, 0), new Date(2026, 11, 23, 8, 0), ahora);
    expect(d.falta).toBe("En 4 días");
    expect(d.dia).toBe("Martes 22/12");
  });

  it("guardia en curso (empezó anoche)", () => {
    const d = describirGuardia(new Date(2026, 11, 17, 20, 0), new Date(2026, 11, 18, 12, 0), ahora);
    expect(d).toMatchObject({ enCurso: true, falta: "Ahora", dias: 0 });
  });
});
