import { Toaster as Sonner } from "sonner";
import { Tilde } from "@/components/Vivo";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      icons={{ success: <Tilde circulo className="size-5" /> }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:rounded-xl! group-[.toaster]:border-border! group-[.toaster]:bg-popover! group-[.toaster]:text-foreground! group-[.toaster]:shadow-lg! group-[.toaster]:text-2sm!",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
