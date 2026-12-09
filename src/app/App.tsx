import { useCallback, useEffect, useState } from 'react'
import { useTranslate } from '../i18n/index.js'
import { useSettings } from '../services/settings.js'
import { useIsMobile, useMobileViewport, usePreventPageScroll } from './viewport.js'
import {
  bindChatPersistence,
  initChat,
  retrySaveSessions,
  selectSession,
  sendMessage,
  useChatStore,
  waitForReady,
} from '../services/chat/store.js'
import { setDraftText } from '../services/chat/drafts.js'
import { isEmbed } from '../services/runtime.js'
import {
  getLaunchQuestion,
  markLaunchSent,
  needsLaunchToken,
  shouldAutoSend,
} from '../services/embed/launch.js'
import { SearchPanel } from '../components/search/SearchPanel.js'
import { closeSearchPanel } from '../components/search/searchPanelState.js'
import { SessionView } from '../components/session/SessionView.js'
import { MobileHeader } from '../components/session/MobileHeader.js'
import { Welcome } from '../components/session/Welcome.js'
import { ensureApiKey } from '../components/settings/settingsDialogState.js'
import { SettingsDialog } from '../components/settings/SettingsDialog.js'
import { Toast } from '../components/base/Toast.js'
import { showToast } from '../components/base/toastState.js'
import { onUploadNotice } from '../services/attachments.js'
import { Button } from '../components/base/Button.js'
import { stopReadAloud } from '../services/speech/readAloud.js'
import { CollapsedSider } from '../components/sider/CollapsedSider.js'
import { closeMobileSider } from '../components/sider/mobileSiderState.js'
import { MobileSider, Sider } from '../components/sider/Sider.js'
import styles from './App.module.css'

export const App = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const embed = isEmbed()
  const needsToken = needsLaunchToken()
  const locale = useSettings((state) => state.locale)
  // 移动端侧边栏以独立抽屉管理开合状态；embed 模式始终隐藏完整侧栏。
  const siderCollapsed = useSettings((state) => state.siderCollapsed) && !isMobile && !embed
  const ready = useChatStore((state) => state.ready)
  const initError = useChatStore((state) => state.initError)
  const saveError = useChatStore((state) => Object.values(state.sessionSaveErrors).some(Boolean))
  const importingHistory = useChatStore((state) => state.importingHistory)
  const session = useChatStore((state) =>
    state.activeId !== null && Object.hasOwn(state.sessionCache, state.activeId)
      ? state.sessionCache[state.activeId]
      : undefined
  )
  const sessionLoadError = useChatStore((state) =>
    state.activeId === null ? false : state.sessionLoadErrors[state.activeId] === true
  )
  const frameRef = useMobileViewport(isMobile)
  const streaming = useChatStore((state) =>
    state.activeId === null ? false : Object.hasOwn(state.streaming, state.activeId)
  )
  const activeId = useChatStore((state) => state.activeId)
  const [launchError, setLaunchError] = useState(false)
  const [launchRetrying, setLaunchRetrying] = useState(false)

  usePreventPageScroll(isMobile)

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // 文件数、存储空间达到上限时，附件上只显示「上传失败」，原因用 toast 说明
  useEffect(() => onUploadNotice(showToast), [])
  useEffect(bindChatPersistence, [])

  // 搜索结果面板只属于当前会话
  useEffect(closeSearchPanel, [activeId])
  // 切换会话时停止朗读
  useEffect(stopReadAloud, [activeId])
  // 移动端选中会话、切换布局后收起抽屉
  useEffect(closeMobileSider, [activeId, isMobile])

  /**
   * 发送 sipad 首问：先等会话列表 ready（带超时），只有 sendMessage 返回 true
   * 才写 nonce 去重标记；失败时问题留在输入框并展示重试入口。
   */
  const sendLaunchQuestion = useCallback(async () => {
    if (!shouldAutoSend()) {
      return
    }
    const question = getLaunchQuestion()
    if (!question) {
      return
    }
    setDraftText(null, question)
    if (!(await waitForReady())) {
      setLaunchError(true)
      return
    }
    if (sendMessage(null)) {
      markLaunchSent()
      setLaunchError(false)
    } else {
      setLaunchError(true)
    }
  }, [])

  /** 重试首问：initError 过时重新初始化；同一条 q、同一个 nonce，成功后同样只发送一次。 */
  const retryLaunchQuestion = useCallback(async () => {
    const question = getLaunchQuestion()
    if (!question) {
      setLaunchError(false)
      return
    }
    setLaunchRetrying(true)
    setDraftText(null, question)
    try {
      void initChat()
      if (!(await waitForReady())) {
        return
      }
      if (sendMessage(null)) {
        markLaunchSent()
        setLaunchError(false)
      }
    } finally {
      setLaunchRetrying(false)
    }
  }, [])

  useEffect(() => {
    // 首次打开先在设置里输入 API Key（代理模式直接放行）
    ensureApiKey()
    void initChat().then(() => sendLaunchQuestion())
  }, [sendLaunchQuestion])

  return (
    <>
      <div ref={frameRef} className={styles.frame}>
        {embed || isMobile ? <MobileSider /> : siderCollapsed ? null : <Sider />}
        <main className={styles.main}>
          {launchError ? (
            <div className={styles.saveError} role="alert">
              <span>{t('embedFirstQuestionFailed')}</span>
              <Button
                variant="outlined"
                size="s"
                disabled={launchRetrying}
                onClick={() => void retryLaunchQuestion()}
              >
                {t('retry')}
              </Button>
            </div>
          ) : null}
          {saveError ? (
            <div className={styles.saveError} role="alert">
              <span>{t('sessionSaveFailed')}</span>
              <Button
                variant="outlined"
                size="s"
                disabled={importingHistory}
                onClick={retrySaveSessions}
              >
                {t('retry')}
              </Button>
            </div>
          ) : null}
          <div className={styles.content}>
            {!embed && siderCollapsed ? <CollapsedSider /> : null}
            {needsToken || !ready || (activeId !== null && !session) ? (
              <div className={styles.loadingView}>
                {isMobile || embed ? <MobileHeader /> : null}
                {needsToken ? (
                  <EmbedGuide />
                ) : (
                  <div className={styles.loadingState} role="status" aria-live="polite">
                    <span>
                      {(!ready ? initError : sessionLoadError)
                        ? t(!ready ? 'sessionListLoadFailed' : 'sessionLoadFailed')
                        : t('sessionLoading')}
                    </span>
                    {(!ready ? initError : sessionLoadError) ? (
                      <Button
                        variant="outlined"
                        size="m"
                        onClick={() => {
                          if (!ready) {
                            // 有 sipad 首问待发时一并重发，避免初始化重试后还要再点一次
                            if (launchError) {
                              void retryLaunchQuestion()
                            } else {
                              void initChat()
                            }
                          } else if (activeId !== null) {
                            selectSession(activeId)
                          }
                        }}
                      >
                        {t('retry')}
                      </Button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : session ? (
              <SessionView
                session={session}
                streaming={streaming}
                siderCollapsed={siderCollapsed}
              />
            ) : (
              <Welcome />
            )}
          </div>
        </main>
        <SearchPanel />
      </div>
      <SettingsDialog />
      <Toast />
    </>
  )
}

/** 代理模式缺少 token：只展示引导，不渲染可发送输入。 */
const EmbedGuide = () => {
  const t = useTranslate()
  return (
    <div className={styles.loadingState} role="alert">
      <div className={styles.guideTitle}>{t('embedOpenFromSipad')}</div>
      <p className={styles.guideText}>{t('embedOpenFromSipadHint')}</p>
    </div>
  )
}
