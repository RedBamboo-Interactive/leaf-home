import { useEffect, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { buttonVariants, SectionHeader, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SettingRow, Switch } from "@redbamboo/ui"
import { fullscreenSetupPath, HomeFullscreenButton } from "./HomeFullscreen"
import { createLocalStore, useLocalStore } from "@redbamboo/utility"
import { useHomeText } from "./home-text"
import { keepScreenAwake, type WakeStatus } from "./screen-wake-lock"

const displayStore = createLocalStore("leaf:home-display", { keepAwake: false, dimAfter: "off" })
const dimMinutes = ["1", "5", "15"]

let wakeStatus: WakeStatus = "idle"
const wakeListeners = new Set<() => void>()

function reportWakeStatus(status: WakeStatus) {
  if (wakeStatus === status) return
  wakeStatus = status
  wakeListeners.forEach(listener => listener())
}

function subscribeWakeStatus(listener: () => void) {
  wakeListeners.add(listener)
  return () => { wakeListeners.delete(listener) }
}

const wakeHint = {
  idle: "keepScreenAwakeHint",
  requesting: "keepScreenAwakeRequesting",
  active: "keepScreenAwakeActive",
  blocked: "keepScreenAwakeBlocked",
  released: "keepScreenAwakeReleased",
} as const

export function useHomeDisplay(signedIn: boolean) {
  const { keepAwake, dimAfter } = useLocalStore(displayStore)
  const wakeLock = navigator.wakeLock
  useEffect(() => {
    if (signedIn && keepAwake === true && wakeLock) return keepScreenAwake(document, wakeLock, reportWakeStatus)
  }, [signedIn, keepAwake, wakeLock])
  return dimMinutes.includes(dimAfter) ? Number(dimAfter) : 0
}

export function HomeDisplaySettings() {
  const { t, locale } = useHomeText()
  const { keepAwake, dimAfter } = useLocalStore(displayStore)
  const wakeSupported = Boolean(navigator.wakeLock)
  const status = useSyncExternalStore(subscribeWakeStatus, () => wakeStatus)
  const hint = !window.isSecureContext ? "keepScreenAwakeInsecure" : wakeSupported ? wakeHint[status] : "keepScreenAwakeUnavailable"
  const value = dimMinutes.includes(dimAfter) ? dimAfter : "off"
  const formatMinutes = (minutes: string) => locale.number(Number(minutes), {
    style: "unit", unit: "minute", unitDisplay: "short",
  })
  return (
    <div className="mt-4">
      <SectionHeader>{t("onThisDevice")}</SectionHeader>
      {document.fullscreenEnabled && (
        <SettingRow label={t("fullscreenCurrent")}>
          <HomeFullscreenButton />
        </SettingRow>
      )}
      <SettingRow label={t("fullscreenOnLaunch")} hint={t("fullscreenOnLaunchHint")}>
        <a className={buttonVariants({ variant: "outline", size: "sm" })} href={fullscreenSetupPath}>
          {t("fullscreenSetup")}
        </a>
      </SettingRow>
      <SettingRow label={t("keepScreenAwake")} hint={t(hint)}>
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
