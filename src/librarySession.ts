// A return to the same owner must never reactivate a previous migration.
let active: { owner: string; controller: AbortController } | undefined;

export function setLibraryOwner(owner: string | null) {
  if (active?.owner === owner) return;
  const previous = active;
  active = owner ? { owner, controller: new AbortController() } : undefined;
  previous?.controller.abort();
}

export function librarySession() {
  if (!active) throw Error("profile unavailable");
  return { owner: active.owner, signal: active.controller.signal };
}
