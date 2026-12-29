import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Accessibility,
  CircleHelp,
  Download,
  LogOut,
  Moon,
  Settings2,
  Sun,
  UserRound,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAccesibilidad } from "@/lib/accesibilidad";
import { useAuth } from "@/lib/auth";
import { useInstalarApp } from "@/lib/pwa";
import { useTheme } from "@/lib/theme";

/**
 * Menú de la cuenta: Mi perfil, Configuración, Centro de ayuda, tema, accesibilidad, instalar la app y salir.
 * Se abre desde la foto o el nombre (barra superior, pie del menú y encabezado en el celular).
 */
export function MenuCuenta({
  children,
  lado = "bottom",
  alinear = "end",
}: {
  children: ReactNode;
  lado?: "top" | "bottom" | "right";
  alinear?: "start" | "end";
}) {
  const { profile, user, isAdmin, can, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const { a, cambiar } = useAccesibilidad();
  const { puede, instalar } = useInstalarApp();
  const navigate = useNavigate();
  const verConfig = isAdmin || can("auditoria", "view");

  const salir = async () => {
    await signOut();
    await navigate({ to: "/auth", replace: true });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={lado} align={alinear} className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-semibold">
            {profile?.full_name || user?.email || "Mi cuenta"}
          </p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/perfil">
            <UserRound /> Mi perfil
          </Link>
        </DropdownMenuItem>
        {verConfig && (
          <DropdownMenuItem asChild>
            <Link to="/configuracion">
              <Settings2 /> Configuración
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/ayuda">
            <CircleHelp /> Centro de ayuda
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={(e) => (e.preventDefault(), toggle(e.currentTarget as Element))}>
          {theme === "dark" ? <Sun /> : <Moon />} {theme === "dark" ? "Modo claro" : "Modo oscuro"}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Accessibility /> Accesibilidad
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-56">
            <DropdownMenuCheckboxItem
              checked={a.texto}
              onCheckedChange={(v) => cambiar("texto", v === true)}
              onSelect={(e) => e.preventDefault()}
            >
              Texto más grande
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={a.contraste}
              onCheckedChange={(v) => cambiar("contraste", v === true)}
              onSelect={(e) => e.preventDefault()}
            >
              Alto contraste
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={a.quieto}
              onCheckedChange={(v) => cambiar("quieto", v === true)}
              onSelect={(e) => e.preventDefault()}
            >
              Sin animaciones
            </DropdownMenuCheckboxItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {puede && (
          <DropdownMenuItem onSelect={() => void instalar()}>
            <Download /> Instalar como app
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => void salir()}
          className="text-destructive focus:text-destructive"
        >
          <LogOut /> Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
