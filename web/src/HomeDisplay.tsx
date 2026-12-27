import { useEffect, useSyncExternalStore } from "react"
import { buttonVariants, SectionHeader, SettingRow, Switch } from "@redbamboo/ui"
import { fullscreenSetupPath, HomeFullscreenButton } from "./HomeFullscreen"
import { createLocalStore, useLocalStore } from "@redbamboo/utility"
import { useHomeText } from "./home-text"
import { keepScreenAwake, type WakeStatus } from "./screen-wake-lock"

const displayStore = createLocalStore("leaf:home-display", { keepAwake: false })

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

export function useHomeWakeLock(signedIn: boolean) {
  const { keepAwake } = useLocalStore(displayStore)
  const wakeLock = navigator.wakeLock
  useEffect(() => {
    if (signedIn && keepAwake === true && wakeLock) return keepScreenAwake(document, wakeLock, reportWakeStatus)
  }, [signedIn, keepAwake, wakeLock])
}

export function HomeDisplaySettings() {
  const { t } = useHomeText()
  const { keepAwake } = useLocalStore(displayStore)
  const wakeSupported = Boolean(navigator.wakeLock)
  const status = useSyncExternalStore(subscribeWakeStatus, () => wakeStatus)
  const hint = !window.isSecureContext ? "keepScreenAwakeInsecure" : wakeSupported ? wakeHint[status] : "keepScreenAwakeUnavailable"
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
    </div>
  )
}
