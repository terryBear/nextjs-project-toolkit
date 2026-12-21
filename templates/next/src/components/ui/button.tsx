import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Button({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "bg-primary text-primary-foreground min-h-11 cursor-pointer rounded-md px-4 font-medium disabled:cursor-default disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}
