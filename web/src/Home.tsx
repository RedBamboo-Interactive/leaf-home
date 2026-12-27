import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { useLocation } from "react-router-dom"
import { HomeDisplaySettings, HomeIdleDimmer, useHomeDisplay } from "./HomeDisplay"
import { HomeFullscreenSetup } from "./HomeFullscreen"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SettingRow } from "@redbamboo/ui"
import { createLocalStore, PluginExtensionSlot, useAuth, useLocalStore } from "@redbamboo/utility"
import { migrateBackground } from "./background"
import { useHomeText } from "./home-text"

function useBackground() {
  const { user } = useAuth()
  const store = useMemo(() => {
    const key = migrateBackground(localStorage, user?.id ?? "")
    return createLocalStore(key, { useAmbience: false })
  }, [user?.id])
  return { store, useAmbience: useLocalStore(store).useAmbience === true }
}

export function HomeSettings() {
  const { t } = useHomeText()
  const { store, useAmbience } = useBackground()
  return (
    <div>
      <PluginExtensionSlot targetPluginId="home" slotId="agent-settings" />
      <SettingRow label={t("homeBackground")}>
        <Select value={useAmbience ? "ambience" : "avatar"} onValueChange={value => {
          if (value === "avatar" || value === "ambience") store.set({ useAmbience: value === "ambience" })
        }}>
          <SelectTrigger className="min-w-0 max-w-[72%]" aria-label={t("homeBackground")} data-setting-path="home.background">
            <SelectValue>{useAmbience ? t("homeAmbience") : t("homeAvatar")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="avatar">{t("homeAvatar")}</SelectItem>
            <SelectItem value="ambience">{t("homeAmbience")}</SelectItem>
          </SelectContent>
        </Select>
      </SettingRow>
      <HomeDisplaySettings />
    </div>
  )
}

function Clock() {
  const { locale } = useHomeText()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 5000)
    document.addEventListener("visibilitychange", update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", update)
    }
  }, [])
  return (
    <div className="leaf-home__time">
      <time dateTime={now.toISOString()}>{locale.date(now, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</time>
      <div className="leaf-home__date">{locale.date(now, { weekday: "long", day: "numeric", month: "long" })}
        <PluginExtensionSlot targetPluginId="home" slotId="weather" />
      </div>
    </div>
  )
}

export function HomePage() {
  const { user } = useAuth()
  const { search } = useLocation()
  const dimAfter = useHomeDisplay(Boolean(user))
  if (!user) return null
  if (new URLSearchParams(search).get("install") === "fullscreen") return <HomeFullscreenSetup />
  return <Dashboard key={user.id} dimAfter={dimAfter} />
}

function Dashboard({ dimAfter }: { dimAfter: number }) {
  const { t } = useHomeText()
  const { useAmbience } = useBackground()
  const [backdrop] = useState(() => document.querySelector<HTMLElement>('[data-slot="home-backdrop"]'))
  const [portrait, setPortrait] = useState<HTMLDivElement | null>(null)
  const [mode, setMode] = useState<"idle" | "prompt" | "call">("idle")

  const context = useMemo(() => ({
    portrait: useAmbience ? null : portrait,
    setMode(value: unknown) {
      if (value === "idle" || value === "prompt" || value === "call") setMode(value)
    },
  }), [portrait, useAmbience])
  const scene = (
    <div className="leaf-home__scene" data-call={mode === "call" || undefined} data-home-background={useAmbience ? "ambience" : "avatar"}>
      {!useAmbience && <div ref={setPortrait} className="leaf-home__portrait" />}
    </div>
  )
  return (
    <section data-slot="home-dashboard" className="leaf-home" aria-label={t("homeMode")}>
      {dimAfter > 0 && mode === "idle" && <HomeIdleDimmer key={dimAfter} minutes={dimAfter} />}
      {backdrop ? createPortal(<div data-plugin-css="home" className="h-full">{scene}</div>, backdrop) : scene}
      <div className="leaf-home__content" data-call={mode === "call" || undefined} data-slot="home-scroll">
        <Clock />
        <div className="leaf-home__rest" data-slot="home-controls">
          {mode === "idle" && <PluginExtensionSlot targetPluginId="home" slotId="media" context={{ backdrop }} />}
          <PluginExtensionSlot targetPluginId="home" slotId="conversation" context={context} />
        </div>
      </div>
    </section>
  )
}
