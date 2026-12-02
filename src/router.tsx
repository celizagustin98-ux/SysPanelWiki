import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
      mutations: {
        retry: 0,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // El contenido scrollea dentro de #contenido (no la ventana): al entrar a otra pantalla vuelve arriba.
    // Sin esto el módulo nuevo abría a mitad de página y sus textos quedaban debajo del encabezado.
    scrollToTopSelectors: ["#contenido"],
    // Precarga el código de la pantalla al pasar el mouse por el menú.
    defaultPreload: "intent",
    defaultPreloadStaleTime: 30_000,
    // Precarga apenas el mouse se apoya (antes esperaba 50 ms) y fundido nativo entre pantallas.
    defaultPreloadDelay: 0,
    defaultViewTransition: true,
  });

  return router;
};
