import { registerMessages, useUiTranslation } from "@redbamboo/ui"
import en from "./locales/en.json"
import de from "./locales/de.json"
import fr from "./locales/fr.json"
import it from "./locales/it.json"

registerMessages("home", { en, fr, de, it })

export function useHomeText() {
  return useUiTranslation<keyof typeof en>("home")
}
