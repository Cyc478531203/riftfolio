declare const __RIFT_STANDALONE__: boolean;

// Guest drafts and notes belong to this browser. No account identity is
// inferred from browser headers when deploying outside the Sites gateway.
function deviceHeaders() {
  const id = localStorage.getItem("rift-device") || crypto.randomUUID();
  localStorage.setItem("rift-device", id);
  return { "x-rift-device": id };
}
export async function readRecords(
  owner: string,
): Promise<Record<string, string>> {
  if (__RIFT_STANDALONE__ || owner === "guest") {
    const storagePrefix = "rift-note:" + owner + ":";
    return Object.fromEntries(
      Object.keys(localStorage)
        .filter((key) => key.startsWith(storagePrefix))
        .map((key) => [
          key.slice(storagePrefix.length),
          localStorage.getItem(key) ?? "",
        ]),
    );
  }
  const prefix = owner + ":";
  const res = await fetch("/api/records", {
    headers: deviceHeaders(),
    cache: "no-store",
  });
  if (!res.ok) throw Error("Notes unavailable");
  const data = (await res.json()) as Record<string, string>;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
}
export async function writeRecord(owner: string, key: string, value: string) {
  const scoped = owner + ":" + key;
  if (__RIFT_STANDALONE__ || owner === "guest") {
    localStorage.setItem("rift-note:" + scoped, value);
    return;
  }
  const result = await fetch("/api/records", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...deviceHeaders() },
    body: JSON.stringify({ key: scoped, value }),
  });
  if (!result.ok) throw Error("Could not save");
}
