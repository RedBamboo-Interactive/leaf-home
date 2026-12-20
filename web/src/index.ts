import "./plugin.css"
import type { LeafAppPlugin } from "@redbamboo/utility"
import { HomePage, HomeSettings } from "./Home"

export const plugin: LeafAppPlugin = {
  id: "home",
  Page: HomePage,
  settingsPanel: { Component: HomeSettings },
}
