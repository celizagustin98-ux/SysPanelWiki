import { describe, expect, it } from "vitest";
import { diasDesde, duracion, estaAbierta, estadoActualizacion, pasoActual } from "@/components/oficina/actualizaciones-dominio";

describe("circuito de actualizaciones", () => {
  it("ubica cada estado en su paso", () => {
    expect(pasoActual("pendiente")).toBe(0);
    expect(pasoActual("programada")).toBe(1);
    expect(pasoActual("en_curso")).toBe(2);
    expect(pasoActual("subido")).toBe(3);
    expect(pasoActual("con_problemas")).toBe(3);
    expect(pasoActual("cancelada")).toBe(-1);
  });

  it("distingue lo que todavía tiene trabajo", () => {
    expect(estaAbierta("pendiente")).toBe(true);
    expect(estaAbierta("en_curso")).toBe(true);
    expect(estaAbierta("con_problemas")).toBe(true);
    expect(estaAbierta("subido")).toBe(false);
    expect(estaAbierta("cancelada")).toBe(false);
  });

  it("muestra nombres claros", () => {
    expect(estadoActualizacion("pendiente").label).toBe("Recibida");
    expect(estadoActualizacion("subido").label).toBe("Terminada");
    expect(estadoActualizacion("raro").label).toBe("Terminada");
  });

  it("cuenta días y duración", () => {
    expect(diasDesde("2026-12-10", new Date(2026, 11, 14, 15))).toBe(4);
    expect(diasDesde(null)).toBe(0);
    expect(duracion("2026-12-14T10:00:00Z", "2026-12-14T10:45:00Z")).toBe("45 min");
    expect(duracion("2026-12-14T10:00:00Z", "2026-12-14T12:10:00Z")).toBe("2 h 10 min");
    expect(duracion("2026-12-14T10:00:00Z", "2026-12-14T12:00:00Z")).toBe("2 h");
    expect(duracion(null, "2026-12-14T12:00:00Z")).toBeNull();
  });
});
