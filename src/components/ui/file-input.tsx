import * as React from "react"

import { cn } from "@/lib/utils"

type FileInputProps = Omit<React.ComponentProps<"input">, "type">

const FileInput = React.forwardRef<HTMLInputElement, FileInputProps>(
  ({ className, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type="file"
        data-slot="file-input"
        className={cn(
          "block w-full max-w-full cursor-pointer rounded-lg text-sm text-muted-foreground outline-none",
          "file:mr-3 file:inline-flex file:h-8 file:cursor-pointer file:items-center file:rounded-lg file:border file:border-solid file:border-foreground/25 file:bg-background file:px-3 file:text-sm file:font-medium file:text-foreground file:shadow-xs file:transition-colors",
          "hover:file:border-foreground/50 hover:file:bg-foreground/10",
          "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:file:border-ring",
          "disabled:cursor-not-allowed disabled:opacity-50 disabled:file:cursor-not-allowed",
          className,
        )}
        {...props}
      />
    )
  },
)
FileInput.displayName = "FileInput"

export { FileInput }
