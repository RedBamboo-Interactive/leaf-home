// Migrate just the presentation preference. Never copy agent identity or overwrite a saved choice.
export function migrateBackground(storage: Pick<Storage, "getItem" | "setItem">, user: string) {
  const key = "home-background:" + user
  if (user && storage.getItem(key) === null) {
    const old = storage.getItem("nova-home-agent:" + user)
    if (old) {
      try {
        const value = JSON.parse(old)?.useAmbience
        if (typeof value === "boolean") storage.setItem(key, JSON.stringify({ useAmbience: value }))
      } catch { /* Retain the default for damaged or unavailable preferences. */ }
    }
  }
  return key
}
