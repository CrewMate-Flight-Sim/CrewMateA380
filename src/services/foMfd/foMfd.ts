import { readSimvar } from "@/api/simvarApi"
import { delay } from "@/lib/utils"

export const FO_MFD_PAGE = "(L:INI_FMC_PAGE2)"

// The aircraft ignores clicks that don't come from the display's own page, and only the sim's debug port reaches that page
const COHERENT_URL = "ws://127.0.0.1:19999/devtools/page"
const PAGE_ID_COUNT = 200
const DU_WIDTH = 768
const DU_HEIGHT = 1024
const DU_GAUGE = "wasm_gauge=DU_A380"
// In panel.cfg, 8 DUs share 768x1024 DU_A380; DU_MFD_R (FO MFD) is defined 8th (index 7)
const EXPECTED_DU_COUNT = 8
const FO_MFD_DU_INDEX = 7

const SCAN_ATTEMPTS = 2
// The webview connects one at a time, so the last page in a full scan waits about 5 s
const CONNECT_TIMEOUT_MS = 10000
const REPLY_TIMEOUT_MS = 3000
const RETRY_DELAY_MS = 500

// Clicks also worked without these waits, but at a low frame rate the display may need a few frames
const HOVER_MS = 80
const PRESS_MS = 50
export const REDRAW_MS = 150

let lastFoMfdId: number | null = null
let preparing: Promise<void> | null = null

export class FoMfd {
  private guid = ""
  private nextId = 0
  private readonly ws: WebSocket

  private constructor(private readonly pageId: number) {
    this.ws = new WebSocket(`${COHERENT_URL}/${pageId}`)
  }

  static async find(): Promise<FoMfd> {
    await preparing
    return FoMfd.search()
  }

  // Finding the page can take 5 s, so look for it when the flight loads and not at the first click
  static prepare(): void {
    if (preparing) return
    preparing = FoMfd.search()
      .then((page) => {
        page.close()
        console.log("[FoMfd] Page found")
      })
      .catch((err) => console.warn("[FoMfd] Page not found yet:", err))
      .finally(() => {
        preparing = null
      })
  }

  // On any page other than expectedPage the click would hit a different button
  async click(x: number, y: number, expectedPage: number): Promise<void> {
    const position = { x, y }
    await this.mouse("WASM_MOUSE_ENTER")
    await this.mouse("WASM_MOUSE_OVER", position)
    await this.mouse("WASM_MOUSE_MOVE", position)
    await delay(HOVER_MS)

    if ((await readSimvar(FO_MFD_PAGE)) !== expectedPage) throw new Error("the FO MFD shows another page")

    await this.mouse("WASM_MOUSE_DOWN", position)
    await delay(PRESS_MS)
    await this.mouse("WASM_MOUSE_UP", position)
    await this.mouse("WASM_CLICK", position)
    await delay(REDRAW_MS)
  }

  // Page ids change every session; try the last known one before scanning all 8 DUs
  private static async search(): Promise<FoMfd> {
    if (lastFoMfdId !== null) {
      // The page refuses a new connection right after one closes, so try the known id twice
      for (let i = 0; i < 2; i++) {
        const cached = await FoMfd.trySingleId(lastFoMfdId)
        if (cached) return cached
        await delay(RETRY_DELAY_MS)
      }
      lastFoMfdId = null
    }

    const allIds = Array.from({ length: PAGE_ID_COUNT }, (_, id) => id)
    for (let attempt = 0; attempt < SCAN_ATTEMPTS; attempt++) {
      const foMfd = await FoMfd.findFromAllDus(allIds)
      if (foMfd) return foMfd
      await delay(RETRY_DELAY_MS)
    }
    throw new Error("FO MFD page not found on port 19999")
  }

  private static async trySingleId(id: number): Promise<FoMfd | null> {
    const page = new FoMfd(id)
    try {
      return await page.identify()
    } catch {
      page.close()
      return null
    }
  }

  private static async findFromAllDus(ids: number[]): Promise<FoMfd | null> {
    const pages = ids.map((id) => new FoMfd(id))
    const results = await Promise.allSettled(pages.map((page) => page.identify()))

    const matched: FoMfd[] = []
    results.forEach((res, i) => {
      if (res.status === "fulfilled") matched.push(res.value)
      else pages[i].close()
    })

    if (matched.length < EXPECTED_DU_COUNT) {
      matched.forEach((p) => p.close())
      return null
    }

    // Sort by MSFS runtime guid (panel.cfg initialization order) and pick index 7 (DU_MFD_R)
    matched.sort((a, b) => Number(a.guid) - Number(b.guid))
    const foMfd = matched[FO_MFD_DU_INDEX]
    matched.filter((p) => p !== foMfd).forEach((p) => p.close())

    lastFoMfdId = foMfd.pageId
    return foMfd
  }

  close(): void {
    this.ws.close()
  }

  private async mouse(event: string, position?: { x: number; y: number }): Promise<void> {
    const args = position ? `,${position.x},${position.y},0` : ""
    await this.evaluate(`Coherent.call("${event}",${this.guid}${args});1`)
  }

  private async identify(): Promise<FoMfd> {
    await this.opened()
    const guid = await this.evaluate(
      `(()=>{const e=[...document.querySelectorAll("wasm-instrument")].find(e=>e.clientWidth===${DU_WIDTH}&&e.clientHeight===${DU_HEIGHT}&&(e.getAttribute("url")||"").includes("${DU_GAUGE}"));return e?e.getAttribute("guid"):""})()`
    )
    if (!guid) throw new Error("not a DU_A380 display")
    this.guid = String(guid)
    return this
  }

  private opened(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("connection timed out")), CONNECT_TIMEOUT_MS)
      this.ws.addEventListener("open", () => {
        clearTimeout(timer)
        resolve()
      })
      this.ws.addEventListener("close", () => {
        clearTimeout(timer)
        reject(new Error("connection closed"))
      })
    })
  }

  private evaluate(expression: string): Promise<unknown> {
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      const listening = new AbortController()
      const settle = (finish: () => void) => {
        clearTimeout(timer)
        listening.abort()
        finish()
      }
      const timer = setTimeout(() => settle(() => reject(new Error("no reply from the FO MFD"))), REPLY_TIMEOUT_MS)

      this.ws.addEventListener("close", () => settle(() => reject(new Error("connection closed"))), {
        signal: listening.signal
      })
      this.ws.addEventListener(
        "message",
        (event) => {
          const reply = JSON.parse(event.data as string)
          if (reply.id !== id) return
          const failed = reply.error || reply.result?.wasThrown
          settle(() =>
            failed ? reject(new Error("the FO MFD refused the call")) : resolve(reply.result?.result?.value)
          )
        },
        { signal: listening.signal }
      )
      this.ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { returnByValue: true, expression } }))
    })
  }
}
