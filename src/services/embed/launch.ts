import { PROXY_MODE, setAccessToken, setEmbedMode } from '../runtime.js'
import { setLocale, setSearch, setThinking, setThemePreference } from '../settings.js'

/** sipad 启动参数；全部来自 URL fragment，解析后立刻清除。 */
export type LaunchInfo = {
  /** sipad 登录态；只在内存使用，不写 localStorage */
  token: string | null
  /** 阅读页拼装好的首个问题 */
  question: string | null
  /** 内嵌对话页，隐藏完整侧栏/设置/附件/语音/联网搜索 */
  embed: boolean
  /** 自动新建会话并发送 question */
  autosend: boolean
  /** sipad 每次导航生成的随机串；同一 nonce 只自动发送一次 */
  nonce: string | null
}

const EMPTY: LaunchInfo = {
  token: null,
  question: null,
  embed: false,
  autosend: false,
  nonce: null,
}

/** nonce 去重标记：只有发送成功才写入，失败后重新加载仍可再试。 */
const nonceKey = (nonce: string) => `sipad:nonce:${nonce}`

const isNonceDone = (nonce: string | null): boolean => {
  if (!nonce) {
    return false
  }
  try {
    return sessionStorage.getItem(nonceKey(nonce)) !== null
  } catch {
    // 存储不可用时退化为「每次加载发送一次」，不阻塞首问。
    return false
  }
}

const markNonceDone = (nonce: string) => {
  try {
    sessionStorage.setItem(nonceKey(nonce), '1')
  } catch {
    // 同上：写入失败只影响 reload 去重，不影响本次对话。
  }
}

/**
 * 立刻把 fragment 从地址栏与历史记录里抹掉。
 * 调用方先读取（快照）再调用本函数，任何后续异常都不会把 token 留在 URL 里。
 */
const clearFragment = () => {
  try {
    history.replaceState(null, '', location.pathname + location.search)
    return
  } catch {
    // 个别受限 WebView 禁止 replaceState，退化为清空 hash（不触发导航）。
  }
  try {
    if (location.hash) {
      location.hash = ''
    }
  } catch {
    // 两种方式都不可用时无法改动地址栏，但 token 仍只保存在内存中。
  }
}

/**
 * 读取并清除 fragment：
 * `#sipad=1&token=…&q=…&theme=dark|light&lang=zh-CN&embed=1&autosend=1&nonce=…`
 *
 * 只有 sipad=1 才视为启动协议；其余 fragment 保持原样，不影响 standalone。
 */
const readLaunch = (): LaunchInfo => {
  // standalone 构建完全不解析 sipad fragment，保持官方 demo 行为不变。
  if (!PROXY_MODE || typeof location === 'undefined') {
    return EMPTY
  }
  let params: URLSearchParams
  try {
    params = new URLSearchParams(location.hash.replace(/^#/, ''))
  } catch {
    return EMPTY
  }
  if (params.get('sipad') !== '1') {
    return EMPTY
  }

  // 先清后解析：token 只进内存，地址栏在做任何取值前就已抹掉。
  clearFragment()

  let info: LaunchInfo
  try {
    const token = params.get('token')?.trim() || null
    const question = params.get('q')?.trim() || null
    const embed = params.get('embed') !== '0'
    info = {
      token,
      question,
      embed,
      autosend: params.get('autosend') === '1',
      nonce: params.get('nonce')?.trim() || null,
    }
  } catch {
    return EMPTY
  }

  setAccessToken(info.token)
  setEmbedMode(info.embed)
  const theme = params.get('theme')
  const lang = params.get('lang')
  // embed 模式下这些 setter 只改内存（见 settings.ts），不会覆盖 standalone 的本地偏好。
  if (theme === 'dark' || theme === 'light') {
    setThemePreference(theme)
  }
  if (lang === 'zh-CN' || lang === 'en-US') {
    setLocale(lang)
  }
  if (info.embed) {
    // 内嵌页只保留文本对话与深度思考；搜索开关在界面上隐藏，也强制关闭。
    setSearch(false)
    setThinking(true)
  }

  return info
}

/** 模块加载即解析：在首屏渲染和 setupTheme 之前生效。 */
const launch: LaunchInfo = readLaunch()

let autoSendStarted = false

/**
 * 本次页面加载是否还应自动发送首问。
 * 同一页面只返回一次 true；同一 nonce 已发送成功过的加载返回 false。
 * 必须在 initChat 完成（或确认 ready）后调用，避免过早消费 q。
 */
export const shouldAutoSend = (): boolean => {
  if (autoSendStarted) {
    return false
  }
  const eligible =
    launch.autosend &&
    launch.token !== null &&
    launch.question !== null &&
    !isNonceDone(launch.nonce)
  if (!eligible) {
    return false
  }
  autoSendStarted = true
  return true
}

/**
 * 待发送的首问；没有启动参数时为 null。
 * 发送失败时保留原值，界面的「首问未发送，点此重试」复用同一条 q。
 */
export const getLaunchQuestion = (): string | null =>
  launch.autosend && launch.token !== null ? launch.question : null

/** sendMessage 返回 true 之后调用：同一 nonce 的后续加载不再自动发送。 */
export const markLaunchSent = () => {
  if (launch.nonce) {
    markNonceDone(launch.nonce)
  }
}

/** 代理模式下没有 token 时展示引导，不渲染可发送输入。 */
export const needsLaunchToken = () => PROXY_MODE && launch.token === null
