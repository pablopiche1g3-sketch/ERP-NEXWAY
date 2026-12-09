import * as React from "react"

import { cn } from "@/lib/utils"

function shouldAutoUppercaseSearch(type?: string, placeholder?: string): boolean {
  const safeType = (type || "text").toLowerCase()
  if (safeType !== "text" && safeType !== "search") return false
  if (safeType === "search") return true
  const ph = (placeholder || "").toLowerCase()
  if (!ph) return false
  if (
    ph.includes("correo") ||
    ph.includes("email") ||
    ph.includes("@") ||
    ph.includes("contraseña") ||
    ph.includes("password") ||
    ph.includes("http") ||
    ph.includes("url") ||
    ph.includes("nota") ||
    ph.includes("observaci") ||
    ph.includes("concepto") ||
    ph.includes("motivo")
  ) {
    return false
  }
  return /(buscar|escribe nombre|sku|c[oó]digo|correlativo|dte|filtrar)/.test(ph)
}

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onChange, placeholder, ...props }, ref) => {
    const autoUpper = shouldAutoUppercaseSearch(type, placeholder)

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (autoUpper && e.target && typeof e.target.value === "string") {
        const upper = e.target.value.toUpperCase()
        if (upper !== e.target.value) {
          const start = e.target.selectionStart
          const end = e.target.selectionEnd
          e.target.value = upper
          if (typeof start === "number" && typeof end === "number") {
            try {
              e.target.setSelectionRange(start, end)
            } catch {}
          }
        }
      }
      onChange?.(e)
    }

    return (
      <input
        type={type}
        placeholder={placeholder}
        onChange={handleChange}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          autoUpper && "uppercase placeholder:normal-case",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
