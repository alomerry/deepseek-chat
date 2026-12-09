/**
 * 运行期开关：由构建期常量与 sipad 启动参数初始化，其他模块只读。
 *
 * - PROXY_MODE：同源代理模式（chat.alomerry.cn）。API 基址为空串，鉴权用
 *   内存里的 X-Access-Token，不接触 API Key。
 * - accessToken：只存在于本模块变量中，刷新即失效，绝不写入 localStorage。
 * - embed：sipad 内嵌对话页，隐藏完整侧栏/设置/附件/语音/联网搜索。
 */
export const PROXY_MODE: boolean = __PROXY_MODE__

let accessToken: string | null = null
let embedMode = false

export const getAccessToken = () => accessToken

export const setAccessToken = (token: string | null) => {
  accessToken = token
}

/**
 * 只读开关，用于渲染分支。
 *
 * 约束：只能在首屏渲染前设置（launch.ts 在模块加载时调用一次）。各组件在
 * render 中直接读取它、不订阅状态，因此不存在因它变化而重渲染的路径；
 * memo/useMemo 也不会因它失效。运行期不要再调用 setEmbedMode。
 */
export const isEmbed = () => embedMode

export const setEmbedMode = (value: boolean) => {
  embedMode = value
}
