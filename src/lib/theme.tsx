import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { quieto } from "@/lib/movimiento";

type Theme = "dark" | "light";
type CtxTema = {
  theme: Theme;
  /** Alterna claro/oscuro. Con `origen` (el botón que se tocó) el tema nuevo se abre en círculo desde ahí. */
  toggle: (origen?: Element | null) => void;
  /** Pone un tema puntual; `ademas` son otros cambios de estado que tienen que entrar en el mismo barrido. */
  poner: (t: Theme, origen?: Element | null, ademas?: () => void) => void;
};
const Ctx = createContext<CtxTema>({ theme: "dark", toggle: () => {}, poner: () => {} });

const COLOR_BARRA: Record<Theme, string> = { light: "#1f2d49", dark: "#0c1426" };

export function ThemeProvider({ children }: { children: ReactNode }) {
  // El script de arranque en __root ya aplicó la clase: se toma de ahí para no parpadear.
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== "undefined" && !document.documentElement.classList.contains("dark") ? "light" : "dark",
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLOR_BARRA[theme]);
    try {
      localStorage.setItem("intranet-theme", theme);
    } catch {
      /* almacenamiento no disponible */
    }
  }, [theme]);

  const poner: CtxTema["poner"] = (siguiente, origen, ademas) => {
    const raiz = document.documentElement;
    // Las transiciones de color se apagan mientras dura el cambio: toda la pantalla cambia junta.
    const aplicar = () => {
      raiz.classList.add("tema-cambiando");
      raiz.classList.toggle("dark", siguiente === "dark");
      flushSync(() => {
        setTheme(siguiente);
        ademas?.();
      });
      void window.getComputedStyle(document.body).backgroundColor;
      window.setTimeout(() => raiz.classList.remove("tema-cambiando"), 60);
    };
    if (!origen || !document.startViewTransition || quieto()) return aplicar();

    const r = origen.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const radio = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    raiz.style.setProperty("--bx", `${x}px`);
    raiz.style.setProperty("--by", `${y}px`);
    raiz.style.setProperty("--br", `${radio}px`);
    raiz.classList.add("barrido");
    const vt = document.startViewTransition(aplicar);
    void vt.finished.catch(() => {}).finally(() => raiz.classList.remove("barrido"));
  };

  const toggle: CtxTema["toggle"] = (origen) => poner(document.documentElement.classList.contains("dark") ? "light" : "dark", origen);

  return <Ctx.Provider value={{ theme, toggle, poner }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
