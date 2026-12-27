import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Link, useNavigate } from "react-router-dom"
import { Button, buttonVariants, SectionHeader, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SettingRow, Switch } from "@redbamboo/ui"
import { createLocalStore, useLocalStore } from "@redbamboo/utility"
import { useHomeText } from "./home-text"
import { keepScreenAwake } from "./screen-wake-lock"

const displayStore = createLocalStore("leaf:home-display", { keepAwake: false, dimAfter: "off" })
const dimMinutes = ["1", "5", "15"]

export function useHomeDisplay() {
  const { keepAwake, dimAfter } = useLocalStore(displayStore)
  const wakeLock = navigator.wakeLock
  useEffect(() => {
    if (keepAwake === true && wakeLock) return keepScreenAwake(document, wakeLock)
  }, [keepAwake, wakeLock])
  return dimMinutes.includes(dimAfter) ? Number(dimAfter) : 0
}

export function HomeDisplaySettings() {
  const { t, locale } = useHomeText()
  const { keepAwake, dimAfter } = useLocalStore(displayStore)
  const wakeSupported = Boolean(navigator.wakeLock)
  const value = dimMinutes.includes(dimAfter) ? dimAfter : "off"
  const formatMinutes = (minutes: string) => locale.number(Number(minutes), {
    style: "unit", unit: "minute", unitDisplay: "short",
  })
  return (
    <div className="mt-4">
      <SectionHeader>{t("onThisDevice")}</SectionHeader>
      <SettingRow label={t("fullscreenOnLaunch")} hint={t("fullscreenOnLaunchHint")}>
        <a className={buttonVariants({ variant: "outline", size: "sm" })} href="/apps/home?install=fullscreen">
          {t("fullscreenSetup")}
        </a>
      </SettingRow>
      <SettingRow label={t("keepScreenAwake")} hint={t(wakeSupported ? "keepScreenAwakeHint" : "keepScreenAwakeUnavailable")}>
        <Switch
          aria-label={t("keepScreenAwake")}
          data-setting-path="home.keepAwake"
          checked={keepAwake === true}
          disabled={!wakeSupported}
          onCheckedChange={checked => displayStore.set({ keepAwake: checked })}
        />
      </SettingRow>
      <SettingRow label={t("dimWhenIdle")} hint={t("dimWhenIdleHint")}>
        <Select value={value} onValueChange={next => {
          if (typeof next === "string" && (next === "off" || dimMinutes.includes(next))) displayStore.set({ dimAfter: next })
        }}>
          <SelectTrigger aria-label={t("dimWhenIdle")} data-setting-path="home.dimAfter">
            <SelectValue>{value === "off" ? t("dimOff") : formatMinutes(value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="off">{t("dimOff")}</SelectItem>
            {dimMinutes.map(minutes => <SelectItem key={minutes} value={minutes}>{formatMinutes(minutes)}</SelectItem>)}
          </SelectContent>
        </Select>
      </SettingRow>
    </div>
  )
}

export function HomeFullscreenSetup() {
  const { t } = useHomeText()
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)

  async function enterFullscreen() {
    try {
      await document.documentElement.requestFullscreen()
      navigate("/apps/home", { replace: true })
    } catch {
      setFailed(true)
    }
  }

  return (
    <section className="flex h-full flex-col items-center justify-center gap-4 overflow-auto p-6 text-center">
      <h1 className="text-xl font-semibold">{t("fullscreenOnLaunch")}</h1>
      <p className="max-w-md text-sm text-text-muted">{t("fullscreenInstallInstructions")}</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link className={buttonVariants({ variant: "ghost" })} to="/apps/home" replace>{t("backToHome")}</Link>
        {document.fullscreenEnabled && (
          <Button variant="outline" onClick={() => void enterFullscreen()}>{t("fullscreenNow")}</Button>
        )}
      </div>
      {failed && <p role="status" className="text-sm text-text-muted">{t("fullscreenUnavailable")}</p>}
    </section>
  )
}

export function HomeIdleDimmer({ minutes }: { minutes: number }) {
  const { t } = useHomeText()
  const [dimmed, setDimmed] = useState(false)

  useEffect(() => {
    let timer: number
    function reset() {
      window.clearTimeout(timer)
      if (!dimmed && document.visibilityState === "visible") {
        timer = window.setTimeout(() => setDimmed(true), minutes * 60_000)
      }
    }
    function onVisibilityChange() {
      setDimmed(false)
      reset()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (dimmed) {
        event.preventDefault()
        event.stopPropagation()
        setDimmed(false)
      } else {
        reset()
      }
    }
    reset()
    document.addEventListener("visibilitychange", onVisibilityChange)
    window.addEventListener("pointerdown", reset, true)
    window.addEventListener("scroll", reset, true)
    window.addEventListener("keydown", onKeyDown, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      window.removeEventListener("pointerdown", reset, true)
      window.removeEventListener("scroll", reset, true)
      window.removeEventListener("keydown", onKeyDown, true)
    }
  }, [dimmed, minutes])

  return dimmed && createPortal(
    <div data-plugin-css="home">
      <button type="button" className="leaf-home__dimmer" aria-label={t("restoreDisplay")} onClick={() => setDimmed(false)} />
    </div>,
    document.body,
  )
}
