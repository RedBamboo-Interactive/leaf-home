import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Button, buttonVariants } from "@redbamboo/ui"
import { useHomeText } from "./home-text"

export const fullscreenSetupPath = "/apps/home?install=fullscreen"

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>
}

const host = window as Window & { leafHomeInstallPrompt?: InstallPrompt }

export function HomeFullscreenButton({ onEntered }: { onEntered?: () => void }) {
  const { t } = useHomeText()
  const [failed, setFailed] = useState(false)

  async function enter() {
    try {
      await document.documentElement.requestFullscreen()
      setFailed(false)
      onEntered?.()
    } catch {
      setFailed(true)
    }
  }

  if (!document.fullscreenEnabled) return null
  return (
    <div>
      <Button variant="outline" onClick={() => void enter()}>{t("fullscreenNow")}</Button>
      {failed && <p role="status" className="mt-1 text-xs text-text-muted">{t("fullscreenUnavailable")}</p>}
    </div>
  )
}

export function HomeFullscreenSetup() {
  const { t } = useHomeText()
  const navigate = useNavigate()
  const [prompt, setPrompt] = useState(host.leafHomeInstallPrompt)
  const [installed, setInstalled] = useState(false)
  const [copied, setCopied] = useState(false)
  const inBrowser = matchMedia("(display-mode: browser)").matches
  const installUrl = new URL(fullscreenSetupPath, window.location.origin).href

  useEffect(() => {
    const update = () => setPrompt(host.leafHomeInstallPrompt)
    const onInstalled = () => {
      delete host.leafHomeInstallPrompt
      setPrompt(undefined)
      setInstalled(true)
    }
    window.addEventListener("beforeinstallprompt", update)
    window.addEventListener("appinstalled", onInstalled)
    update()
    return () => {
      window.removeEventListener("beforeinstallprompt", update)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])

  async function install() {
    if (!prompt) return
    delete host.leafHomeInstallPrompt
    setPrompt(undefined)
    try {
      const choice = await prompt.prompt()
      if (choice.outcome === "accepted") setInstalled(true)
    } catch {
      // The browser menu instructions stay available if the prompt expired.
    }
  }

  async function copySetupLink() {
    try {
      await navigator.clipboard.writeText(installUrl)
      setCopied(true)
    } catch {
      // The address is also visible and selectable.
    }
  }

  return (
    <section className="flex h-full flex-col items-center justify-center gap-4 overflow-auto p-6 text-center">
      <h1 className="text-xl font-semibold">{t("fullscreenInstall")}</h1>
      <p role={installed ? "status" : undefined} className="max-w-md text-sm text-text-muted">
        {t(installed ? "fullscreenInstalled" : inBrowser ? "fullscreenInstallInstructions" : "fullscreenOpenInChrome")}
      </p>
      {!inBrowser && (
        <div className="flex max-w-full flex-col items-center gap-2">
          <p className="select-all break-all text-xs text-text-muted">{installUrl}</p>
          {navigator.clipboard && (
            <Button variant="outline" onClick={() => void copySetupLink()}>
              {t(copied ? "fullscreenLinkCopied" : "fullscreenCopyLink")}
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {inBrowser && prompt && !installed && <Button onClick={() => void install()}>{t("fullscreenInstall")}</Button>}
        <HomeFullscreenButton onEntered={() => navigate("/apps/home", { replace: true })} />
        <Link className={buttonVariants({ variant: "ghost" })} to="/apps/home" replace>{t("backToHome")}</Link>
      </div>
    </section>
  )
}
