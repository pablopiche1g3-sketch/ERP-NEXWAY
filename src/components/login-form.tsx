"use client"

import * as React from "react"
import { ShieldCheck, Loader2, AlertCircle, Mail, Lock, KeyRound, ArrowLeft, CheckCircle2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { supabase, purgeLegacyClientCredentialStorage } from "@/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useToast } from "@/hooks/use-toast"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

type AuthViewMode = "login" | "otp_request" | "otp_reset"

export default function LoginForm() {
  const [viewMode, setViewMode] = React.useState<AuthViewMode>("login")
  const [isLoading, setIsLoading] = React.useState(false)
  const [authError, setAuthError] = React.useState<string | null>(null)
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null)

  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")

  // Recuperación verificada por OTP de un solo uso (expira en 8 min, máx 4 intentos)
  const [otpEmail, setOtpEmail] = React.useState("")
  const [otpCode, setOtpCode] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")

  const { toast } = useToast()
  const router = useRouter()

  React.useEffect(() => {
    purgeLegacyClientCredentialStorage()
  }, [])

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const rawIdentifier = email.toLowerCase().trim()
    if (!rawIdentifier || !password) {
      setAuthError("Por favor ingresa tu usuario/correo y contraseña.")
      return
    }

    setIsLoading(true)
    setAuthError(null)
    setInfoMessage(null)

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: rawIdentifier,
          password,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Credenciales inválidas.")
      }

      // Sincronizar estado reactivo del cliente SSR desde las cookies establecidas por el servidor
      await supabase.auth.getSession()

      toast({
        title: "Acceso Seguro Verificado",
        description: "Sesión iniciada correctamente.",
      })
      router.refresh()
      router.push("/")
    } catch (error: any) {
      setAuthError(error?.message || "No se pudo iniciar sesión.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetEmail = otpEmail.toLowerCase().trim()
    if (!targetEmail || !targetEmail.includes("@")) {
      setAuthError("Ingresa un correo electrónico corporativo válido.")
      return
    }

    setIsLoading(true)
    setAuthError(null)
    setInfoMessage(null)

    try {
      const res = await fetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "request",
          email: targetEmail,
          purpose: "PASSWORD_RECOVERY",
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "No se pudo solicitar el código OTP.")
      }

      setInfoMessage(
        data.message ||
          "Si el correo está registrado, enviamos un código de 6 dígitos (válido por 8 minutos y un solo uso)."
      )
      setViewMode("otp_reset")
    } catch (err: any) {
      setAuthError(err?.message || "Error al solicitar código OTP.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleCompleteOtpReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (otpCode.replace(/\D/g, "").length !== 6) {
      setAuthError("Ingresa el código OTP de 6 dígitos enviado a tu correo.")
      return
    }
    if (!newPassword || newPassword !== confirmPassword) {
      setAuthError("Las contraseñas nuevas no coinciden.")
      return
    }

    setIsLoading(true)
    setAuthError(null)

    try {
      const res = await fetch("/api/auth/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: otpEmail.toLowerCase().trim(),
          otpCode: otpCode.trim(),
          newPassword,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "No se pudo actualizar la contraseña.")
      }

      toast({
        title: "Contraseña Actualizada",
        description: "Ya puedes iniciar sesión con tu nueva contraseña.",
      })
      setEmail(otpEmail.toLowerCase().trim())
      setPassword("")
      setOtpCode("")
      setNewPassword("")
      setConfirmPassword("")
      setInfoMessage("Contraseña restablecida con éxito. Ingresa tus credenciales.")
      setViewMode("login")
    } catch (err: any) {
      setAuthError(err?.message || "No se pudo restablecer la contraseña.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="w-full rounded-[24px] bg-card border border-border shadow-xl overflow-hidden transition-colors duration-300">
      <CardHeader className="text-center pb-5 pt-8 px-8 space-y-3">
        <div className="mx-auto w-14 h-14 bg-primary/10 rounded-2xl border border-primary/20 flex items-center justify-center">
          <ShieldCheck className="h-7 w-7 text-primary" />
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-foreground font-headline">
            NexWay ERP
          </h1>
          <p className="text-muted-foreground text-xs font-medium">
            {viewMode === "login"
              ? "Acceso Corporativo Protegido"
              : "Recuperación Segura con Código OTP (1 Solo Uso)"}
          </p>
        </div>
      </CardHeader>

      <CardContent className="px-8 pb-8 space-y-5">
        {authError && (
          <Alert variant="destructive" className="rounded-xl text-xs">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle className="font-bold text-xs">Aviso de Seguridad</AlertTitle>
            <AlertDescription className="text-xs">{authError}</AlertDescription>
          </Alert>
        )}

        {infoMessage && (
          <Alert className="rounded-xl text-xs border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <AlertTitle className="font-bold text-xs">Verificación</AlertTitle>
            <AlertDescription className="text-xs">{infoMessage}</AlertDescription>
          </Alert>
        )}

        {viewMode === "login" && (
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground ml-1">
                Correo o Usuario Corporativo
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  autoComplete="username"
                  placeholder="usuario@empresa.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLoading}
                  className="pl-10 h-11 rounded-xl text-sm font-medium"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between ml-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null)
                    setInfoMessage(null)
                    setOtpEmail(email.includes("@") ? email : "")
                    setViewMode("otp_request")
                  }}
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  className="pl-10 h-11 rounded-xl text-sm font-medium"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full h-11 rounded-xl font-bold text-sm shadow-md transition-all"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verificando sesión...
                </>
              ) : (
                "Iniciar Sesión"
              )}
            </Button>

            <p className="text-[10.5px] text-center text-muted-foreground pt-1 leading-relaxed">
              El PIN numérico es de uso exclusivamente interno para créditos y autorizaciones dentro del sistema.
            </p>
          </form>
        )}

        {viewMode === "otp_request" && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground ml-1">
                Correo Electrónico Registrado
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="email"
                  required
                  placeholder="correo@empresa.com"
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  disabled={isLoading}
                  className="pl-10 h-11 rounded-xl text-sm"
                />
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed px-1">
                Recibirás un código OTP de 6 dígitos con validez estricta de 8 minutos y un solo uso.
              </p>
            </div>

            <Button type="submit" disabled={isLoading} className="w-full h-11 rounded-xl font-bold text-sm">
              {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
              Enviar Código OTP
            </Button>

            <button
              type="button"
              onClick={() => {
                setAuthError(null)
                setInfoMessage(null)
                setViewMode("login")
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground pt-1"
            >
              <ArrowLeft size={13} /> Volver al inicio de sesión
            </button>
          </form>
        )}

        {viewMode === "otp_reset" && (
          <form onSubmit={handleCompleteOtpReset} className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground ml-1">
                Código OTP (6 dígitos)
              </label>
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={isLoading}
                className="h-11 rounded-xl text-center font-mono text-lg font-black tracking-[0.4em]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground ml-1">
                Nueva Contraseña
              </label>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="Mín. 8 (Operativos) / 12 (Admin o Encargado)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isLoading}
                className="h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground ml-1">
                Confirmar Contraseña
              </label>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="Repite la nueva contraseña"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isLoading}
                className="h-10 rounded-xl text-xs"
              />
              <p className="text-[10.5px] text-muted-foreground leading-snug pt-0.5">
                Política: 8+ caracteres para roles operativos y 12+ caracteres para Admin/Encargado (con letra, número y bloqueo de claves filtradas).
              </p>
            </div>

            <Button type="submit" disabled={isLoading} className="w-full h-11 rounded-xl font-bold text-sm">
              {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Verificar OTP y Guardar Contraseña
            </Button>

            <button
              type="button"
              onClick={() => {
                setAuthError(null)
                setViewMode("login")
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground pt-1"
            >
              <ArrowLeft size={13} /> Cancelar y volver
            </button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
