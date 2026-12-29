import { readSimvar } from "@/api/simvarApi"
import { delay } from "@/lib/utils"
import { FO_MFD_PAGE, FoMfd } from "@/services/foMfd/foMfd"

const SURV_PAGE = 91
const XPDR_MODE = "(L:INI_TCAS_STBY_STATE)"
const XPDR_STANDBY = 0
const STANDBY_CHECKS = 5
const STANDBY_CHECK_DELAY_MS = 300

const DEFAULT_SETTINGS_BUTTON = { x: 664, y: 872 }
const DEFAULT_SETTINGS_CONFIRM = { x: 660, y: 903 }
const XPDR_STBY_BUTTON = { x: 219, y: 327 }

// ALT RPTG and the ADS-B buttons toggle and can't be read, so pressing them could turn them off
export function selectSurvDefaults(): Promise<boolean> {
  return clickOnSurvPage("Default settings", [DEFAULT_SETTINGS_BUTTON, DEFAULT_SETTINGS_CONFIRM])
}

// Writing the LVar would leave ALT RPTG and ADS-B TRAFFIC on; the button turns them off too
export async function selectXpdrStandby(): Promise<boolean> {
  // In standby this button turns everything back on
  if ((await readSimvar(XPDR_MODE)) === XPDR_STANDBY) return true
  if (!(await clickOnSurvPage("XPDR standby", [XPDR_STBY_BUTTON]))) return false
  // The aircraft can take a moment to report the new mode after the click
  for (let check = 0; check < STANDBY_CHECKS; check++) {
    if ((await readSimvar(XPDR_MODE)) === XPDR_STANDBY) return true
    await delay(STANDBY_CHECK_DELAY_MS)
  }
  return false
}

async function clickOnSurvPage(name: string, buttons: { x: number; y: number }[]): Promise<boolean> {
  let page: FoMfd | null = null
  try {
    if ((await readSimvar(FO_MFD_PAGE)) !== SURV_PAGE) throw new Error("the SURV page is not open")
    page = await FoMfd.find()
    for (const button of buttons) await page.click(button.x, button.y, SURV_PAGE)
    console.log(`[SurvPage] ${name} selected`)
    return true
  } catch (err) {
    console.warn(`[SurvPage] ${name} not selected:`, err)
    return false
  } finally {
    page?.close()
  }
}
