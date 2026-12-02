import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/AppShell";
import { CentroAyuda } from "@/components/ayuda/CentroAyuda";

export const Route = createFileRoute("/_app/ayuda")({
  validateSearch: (s: Record<string, unknown>): { tema?: string } =>
    typeof s.tema === "string" && /^[a-z0-9-]{1,40}$/.test(s.tema) ? { tema: s.tema } : {},
  ssr: false,
  head: () => ({
    meta: [
      { title: "Centro de ayuda · Nodara" },
      { name: "description", content: "Cómo se usa cada módulo del sistema, paso a paso." },
    ],
  }),
  component: Ayuda,
});

function Ayuda() {
  const { tema } = Route.useSearch();
  const navigate = useNavigate({ from: "/ayuda" });
  return (
    <div>
      <PageHeader
        title="Centro de ayuda"
        description="Cómo se usa cada módulo, paso a paso. Buscá una palabra o elegí un tema; también se puede descargar como manual en PDF."
      />
      <CentroAyuda
        temaInicial={tema}
        // La dirección guarda el tema abierto: se puede compartir o volver con «atrás».
        onTema={(id) => void navigate({ search: { tema: id }, replace: true })}
      />
    </div>
  );
}
