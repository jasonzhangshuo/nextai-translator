/**
 * 整页双语翻译 + 网页总结模块
 * 功能：悬浮球 + 弹出菜单 + 整页翻译 + 双语对照 + 网页总结
 */
import * as utils from '@/common/utils'
import { getSettings } from '@/common/utils'
import { getEngine } from '@/common/engines'
import icon from '@/common/assets/images/icon.png'

// ============ 常量 ============

const TRANSLATED_ATTR = 'data-nextai-translated'
const TRANSLATED_CLASS = '__nextai-translated-text'
const FLOAT_BALL_ID = '__nextai-page-translator-ball'
const FLOAT_MENU_ID = '__nextai-page-translator-menu'
const SUMMARY_PANEL_ID = '__nextai-page-summary-panel'
const PROGRESS_BAR_ID = '__nextai-page-translator-progress'
const STYLE_ID = '__nextai-page-translator-style'

const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'CODE',
    'PRE',
    'SVG',
    'MATH',
    'CANVAS',
    'VIDEO',
    'AUDIO',
    'IMG',
    'INPUT',
    'TEXTAREA',
    'SELECT',
    'BUTTON',
    'NOSCRIPT',
    'IFRAME',
    'OBJECT',
    'EMBED',
])

const BLOCK_TAGS = new Set([
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'TD',
    'TH',
    'BLOCKQUOTE',
    'FIGCAPTION',
    'DT',
    'DD',
    'CAPTION',
    'SUMMARY',
    'LABEL',
    'ARTICLE',
    'SECTION',
    'ASIDE',
])

// ============ 状态管理 ============

let isTranslating = false
let isTranslated = false
let isSummarizing = false
let isMenuOpen = false
let abortController: AbortController | null = null
let totalSegments = 0
let translatedSegments = 0

// ============ 样式注入 ============

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return

    const style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = `
        /* ===== 悬浮球 ===== */
        #${FLOAT_BALL_ID} {
            position: fixed;
            bottom: 80px;
            right: 30px;
            width: 48px;
            height: 48px;
            border-radius: 50%;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            box-shadow: 0 4px 15px rgba(102, 126, 234, 0.4);
            cursor: pointer;
            z-index: 2147483646;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s ease;
            user-select: none;
            -webkit-user-select: none;
        }
        #${FLOAT_BALL_ID}:hover {
            transform: scale(1.1);
            box-shadow: 0 6px 20px rgba(102, 126, 234, 0.6);
        }
        #${FLOAT_BALL_ID}:active { transform: scale(0.95); }
        #${FLOAT_BALL_ID}.translating {
            animation: __nextai-pulse 1.5s infinite;
        }
        #${FLOAT_BALL_ID}.translated {
            background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%);
            box-shadow: 0 4px 15px rgba(67, 233, 123, 0.4);
        }
        #${FLOAT_BALL_ID} img {
            width: 28px;
            height: 28px;
            pointer-events: none;
        }
        #${FLOAT_BALL_ID} .ball-spinner {
            width: 24px;
            height: 24px;
            border: 3px solid rgba(255,255,255,0.3);
            border-top: 3px solid #fff;
            border-radius: 50%;
            animation: __nextai-spin 0.8s linear infinite;
        }

        /* ===== 弹出菜单 ===== */
        #${FLOAT_MENU_ID} {
            position: fixed;
            right: 30px;
            width: 180px;
            background: #fff;
            border-radius: 12px;
            box-shadow: 0 8px 30px rgba(0,0,0,0.15), 0 2px 8px rgba(0,0,0,0.08);
            z-index: 2147483646;
            overflow: hidden;
            opacity: 0;
            transform: translateY(8px) scale(0.95);
            transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            pointer-events: none;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #${FLOAT_MENU_ID}.open {
            opacity: 1;
            transform: translateY(0) scale(1);
            pointer-events: auto;
        }
        .nextai-menu-item {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 12px 16px;
            cursor: pointer;
            transition: background 0.15s;
            font-size: 14px;
            color: #333;
            border: none;
            background: none;
            width: 100%;
            text-align: left;
        }
        .nextai-menu-item:hover {
            background: #f0f2ff;
        }
        .nextai-menu-item:active {
            background: #e0e4ff;
        }
        .nextai-menu-item svg {
            width: 18px;
            height: 18px;
            flex-shrink: 0;
        }
        .nextai-menu-divider {
            height: 1px;
            background: #eee;
            margin: 0;
        }

        /* ===== 进度条 ===== */
        #${PROGRESS_BAR_ID} {
            position: fixed;
            top: 0;
            left: 0;
            height: 3px;
            background: linear-gradient(90deg, #667eea, #764ba2);
            z-index: 2147483647;
            transition: width 0.3s ease;
            border-radius: 0 2px 2px 0;
        }

        /* ===== 翻译文本 ===== */
        .${TRANSLATED_CLASS} {
            display: block;
            margin-top: 6px;
            padding: 8px 12px;
            background: linear-gradient(135deg, rgba(102, 126, 234, 0.06), rgba(118, 75, 162, 0.06));
            border-left: 3px solid #667eea;
            border-radius: 0 6px 6px 0;
            color: #444;
            font-size: 0.95em;
            line-height: 1.6;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
            word-wrap: break-word;
            animation: __nextai-fadeIn 0.3s ease;
        }
        /* 深色模式 - 通过 JS 动态添加的类 */
        .${TRANSLATED_CLASS}.__nextai-dark {
            background: linear-gradient(135deg, rgba(102, 126, 234, 0.15), rgba(118, 75, 162, 0.15));
            color: #e0e0e0 !important;
            border-left-color: #8b9cf7;
        }
        /* 系统级深色模式兜底 */
        @media (prefers-color-scheme: dark) {
            .${TRANSLATED_CLASS}:not(.__nextai-light) {
                background: linear-gradient(135deg, rgba(102, 126, 234, 0.15), rgba(118, 75, 162, 0.15));
                color: #e0e0e0 !important;
                border-left-color: #8b9cf7;
            }
        }
        td .${TRANSLATED_CLASS}, th .${TRANSLATED_CLASS} { margin-top: 4px; padding: 4px 8px; font-size: 0.9em; }
        h1 .${TRANSLATED_CLASS} { font-size: 0.85em; }
        h2 .${TRANSLATED_CLASS} { font-size: 0.88em; }
        h3 .${TRANSLATED_CLASS} { font-size: 0.9em; }
        li .${TRANSLATED_CLASS} { margin-top: 2px; padding: 4px 10px; }

        /* ===== 总结面板 ===== */
        #${SUMMARY_PANEL_ID} {
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: min(600px, 90vw);
            max-height: 80vh;
            background: #fff;
            border-radius: 16px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.2), 0 4px 16px rgba(0,0,0,0.1);
            z-index: 2147483647;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            animation: __nextai-fadeIn 0.3s ease;
        }
        @media (prefers-color-scheme: dark) {
            #${SUMMARY_PANEL_ID} {
                background: #1e1e2e;
                color: #cdd6f4;
            }
            #${SUMMARY_PANEL_ID} .summary-header {
                background: linear-gradient(135deg, #45475a, #313244) !important;
                color: #cdd6f4 !important;
            }
            #${SUMMARY_PANEL_ID} .summary-body {
                color: #cdd6f4 !important;
            }
            #${FLOAT_MENU_ID} {
                background: #1e1e2e;
            }
            .nextai-menu-item {
                color: #cdd6f4;
            }
            .nextai-menu-item:hover {
                background: #313244;
            }
            .nextai-menu-divider {
                background: #45475a;
            }
        }
        #${SUMMARY_PANEL_ID} .summary-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 16px 20px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: #fff;
            flex-shrink: 0;
        }
        #${SUMMARY_PANEL_ID} .summary-header h3 {
            margin: 0;
            font-size: 16px;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        #${SUMMARY_PANEL_ID} .summary-close {
            width: 28px;
            height: 28px;
            border-radius: 50%;
            border: none;
            background: rgba(255,255,255,0.2);
            color: #fff;
            font-size: 16px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.15s;
        }
        #${SUMMARY_PANEL_ID} .summary-close:hover {
            background: rgba(255,255,255,0.35);
        }
        #${SUMMARY_PANEL_ID} .summary-body {
            padding: 20px;
            overflow-y: auto !important;
            flex: 1;
            min-height: 0;
            font-size: 15px;
            line-height: 1.8;
            color: #333;
            word-wrap: break-word;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: thin;
            scrollbar-color: rgba(102,126,234,0.3) transparent;
        }
        #${SUMMARY_PANEL_ID} .summary-body::-webkit-scrollbar {
            width: 6px;
        }
        #${SUMMARY_PANEL_ID} .summary-body::-webkit-scrollbar-track {
            background: transparent;
        }
        #${SUMMARY_PANEL_ID} .summary-body::-webkit-scrollbar-thumb {
            background: rgba(102,126,234,0.3);
            border-radius: 3px;
        }
        #${SUMMARY_PANEL_ID} .summary-body::-webkit-scrollbar-thumb:hover {
            background: rgba(102,126,234,0.5);
        }
        #${SUMMARY_PANEL_ID} .summary-loading {
            display: flex;
            align-items: center;
            gap: 10px;
            color: #888;
            font-size: 14px;
        }
        #${SUMMARY_PANEL_ID} .summary-loading .ball-spinner {
            width: 18px;
            height: 18px;
            border: 2px solid rgba(102,126,234,0.2);
            border-top: 2px solid #667eea;
            border-radius: 50%;
            animation: __nextai-spin 0.8s linear infinite;
        }
        .nextai-summary-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0,0,0,0.4);
            z-index: 2147483646;
            animation: __nextai-fadeIn 0.2s ease;
        }

        /* ===== 动画 ===== */
        @keyframes __nextai-pulse {
            0% { box-shadow: 0 0 0 0 rgba(102, 126, 234, 0.7); }
            70% { box-shadow: 0 0 0 15px rgba(102, 126, 234, 0); }
            100% { box-shadow: 0 0 0 0 rgba(102, 126, 234, 0); }
        }
        @keyframes __nextai-spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }
        @keyframes __nextai-fadeIn {
            from { opacity: 0; transform: translateY(-4px); }
            to { opacity: 1; transform: translateY(0); }
        }
    `
    document.head.appendChild(style)
}

// ============ SVG 图标 ============

const ICON_TRANSLATE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`
const ICON_SUMMARY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`
const ICON_REMOVE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`
const ICON_CANCEL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`

// ============ 悬浮球 ============

function createFloatBall() {
    if (document.getElementById(FLOAT_BALL_ID)) return

    const ball = document.createElement('div')
    ball.id = FLOAT_BALL_ID

    const img = document.createElement('img')
    img.src = utils.getAssetUrl(icon)
    ball.appendChild(img)

    // 拖拽支持
    let isDragging = false
    let startY = 0
    let startBottom = 0

    ball.addEventListener('mousedown', (e) => {
        isDragging = false
        startY = e.clientY
        startBottom = parseInt(ball.style.bottom || '80')

        const onMouseMove = (e: MouseEvent) => {
            const deltaY = startY - e.clientY
            if (Math.abs(deltaY) > 3) isDragging = true
            ball.style.bottom = `${Math.max(20, Math.min(window.innerHeight - 68, startBottom + deltaY))}px`
        }
        const onMouseUp = () => {
            document.removeEventListener('mousemove', onMouseMove)
            document.removeEventListener('mouseup', onMouseUp)
            if (!isDragging) {
                handleBallClick()
            }
        }
        document.addEventListener('mousemove', onMouseMove)
        document.addEventListener('mouseup', onMouseUp)
    })

    document.body.appendChild(ball)
}

function updateBallState(state: 'idle' | 'translating' | 'translated') {
    const ball = document.getElementById(FLOAT_BALL_ID)
    if (!ball) return

    ball.classList.remove('translating', 'translated')

    switch (state) {
        case 'idle': {
            ball.innerHTML = ''
            const img = document.createElement('img')
            img.src = utils.getAssetUrl(icon)
            ball.appendChild(img)
            break
        }
        case 'translating':
            ball.classList.add('translating')
            ball.innerHTML = '<div class="ball-spinner"></div>'
            break
        case 'translated': {
            ball.classList.add('translated')
            ball.innerHTML = ''
            const checkSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
            checkSvg.setAttribute('width', '24')
            checkSvg.setAttribute('height', '24')
            checkSvg.setAttribute('viewBox', '0 0 24 24')
            checkSvg.setAttribute('fill', 'none')
            checkSvg.setAttribute('stroke', 'white')
            checkSvg.setAttribute('stroke-width', '3')
            checkSvg.setAttribute('stroke-linecap', 'round')
            checkSvg.setAttribute('stroke-linejoin', 'round')
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
            path.setAttribute('d', 'M20 6L9 17l-5-5')
            checkSvg.appendChild(path)
            ball.appendChild(checkSvg)
            break
        }
    }
}

// ============ 弹出菜单 ============

function createMenu() {
    let menu = document.getElementById(FLOAT_MENU_ID)
    if (menu) return menu

    menu = document.createElement('div')
    menu.id = FLOAT_MENU_ID

    // 菜单内容会根据状态动态更新
    document.body.appendChild(menu)
    return menu
}

function updateMenuItems() {
    const menu = document.getElementById(FLOAT_MENU_ID)
    if (!menu) return

    menu.innerHTML = ''

    if (isTranslating || isSummarizing) {
        // 正在翻译/总结中：只显示取消按钮
        const cancelItem = createMenuItem(ICON_CANCEL, isTranslating ? '取消翻译' : '取消总结', () => {
            cancelTranslation()
            closeSummaryPanel()
            closeMenu()
        })
        menu.appendChild(cancelItem)
    } else if (isTranslated) {
        // 已翻译完成：显示移除翻译 + 总结
        const removeItem = createMenuItem(ICON_REMOVE, '移除翻译', () => {
            removeTranslations()
            closeMenu()
        })
        menu.appendChild(removeItem)
        menu.appendChild(createDivider())
        const summaryItem = createMenuItem(ICON_SUMMARY, '总结此页面', () => {
            closeMenu()
            summarizePage()
        })
        menu.appendChild(summaryItem)
    } else {
        // 默认状态：翻译 + 总结
        const translateItem = createMenuItem(ICON_TRANSLATE, '翻译此页面', () => {
            closeMenu()
            translatePage()
        })
        menu.appendChild(translateItem)
        menu.appendChild(createDivider())
        const summaryItem = createMenuItem(ICON_SUMMARY, '总结此页面', () => {
            closeMenu()
            summarizePage()
        })
        menu.appendChild(summaryItem)
    }
}

function createMenuItem(iconSvg: string, label: string, onClick: () => void): HTMLElement {
    const item = document.createElement('div')
    item.className = 'nextai-menu-item'
    item.innerHTML = iconSvg + `<span>${label}</span>`
    item.addEventListener('click', (e) => {
        e.stopPropagation()
        onClick()
    })
    return item
}

function createDivider(): HTMLElement {
    const divider = document.createElement('div')
    divider.className = 'nextai-menu-divider'
    return divider
}

function toggleMenu() {
    const menu = document.getElementById(FLOAT_MENU_ID) || createMenu()
    const ball = document.getElementById(FLOAT_BALL_ID)

    if (isMenuOpen) {
        closeMenu()
    } else {
        // 更新菜单内容
        updateMenuItems()

        // 定位菜单到悬浮球上方
        if (ball) {
            const ballRect = ball.getBoundingClientRect()
            const bottomOffset = window.innerHeight - ballRect.top + 8
            menu.style.bottom = `${bottomOffset}px`
        }

        menu.classList.add('open')
        isMenuOpen = true

        // 点击其他地方关闭菜单
        setTimeout(() => {
            document.addEventListener('click', closeMenuOnOutsideClick)
        }, 0)
    }
}

function closeMenu() {
    const menu = document.getElementById(FLOAT_MENU_ID)
    if (menu) {
        menu.classList.remove('open')
    }
    isMenuOpen = false
    document.removeEventListener('click', closeMenuOnOutsideClick)
}

function closeMenuOnOutsideClick(e: MouseEvent) {
    const menu = document.getElementById(FLOAT_MENU_ID)
    const ball = document.getElementById(FLOAT_BALL_ID)
    const target = e.target as HTMLElement
    if (menu && !menu.contains(target) && ball && !ball.contains(target)) {
        closeMenu()
    }
}

// ============ 进度条 ============

function showProgressBar() {
    let bar = document.getElementById(PROGRESS_BAR_ID) as HTMLDivElement
    if (!bar) {
        bar = document.createElement('div')
        bar.id = PROGRESS_BAR_ID
        document.body.appendChild(bar)
    }
    bar.style.width = '0%'
    bar.style.display = 'block'
}

function updateProgressBar() {
    const bar = document.getElementById(PROGRESS_BAR_ID)
    if (!bar || totalSegments === 0) return
    const percent = Math.min(100, (translatedSegments / totalSegments) * 100)
    bar.style.width = `${percent}%`
}

function hideProgressBar() {
    const bar = document.getElementById(PROGRESS_BAR_ID)
    if (bar) {
        bar.style.width = '100%'
        setTimeout(() => {
            bar.style.display = 'none'
        }, 500)
    }
}

// ============ 文本提取 ============

function shouldTranslateElement(el: Element): boolean {
    if (SKIP_TAGS.has(el.tagName)) return false
    if (el.closest('[contenteditable="true"]')) return false
    if (el.getAttribute(TRANSLATED_ATTR)) return false
    const id = el.id || ''
    if (id.includes('__yetone-nextai') || id.includes('__nextai-page')) return false
    return true
}

function getTextContent(el: Element): string {
    let text = ''
    el.childNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            text += node.textContent || ''
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            const child = node as Element
            const display = window.getComputedStyle(child).display
            if (display === 'inline' || display === 'inline-block') {
                text += getTextContent(child)
            }
        }
    })
    return text.trim()
}

interface TranslationSegment {
    element: Element
    text: string
}

function collectTranslatableSegments(): TranslationSegment[] {
    const segments: TranslationSegment[] = []
    const seen = new Set<Element>()

    function walk(el: Element) {
        if (!shouldTranslateElement(el)) return

        if (BLOCK_TAGS.has(el.tagName)) {
            const text = getTextContent(el)
            if (text.length >= 10 && /[a-zA-Z]/.test(text)) {
                if (!seen.has(el)) {
                    seen.add(el)
                    segments.push({ element: el, text })
                }
                return
            }
        }

        for (const child of Array.from(el.children)) {
            walk(child)
        }
    }

    walk(document.body)
    return segments
}

/** 收集页面所有可见文本用于总结 */
function collectPageText(): string {
    const segments = collectTranslatableSegments()
    const texts = segments.map((s) => s.text).filter((t) => t.length > 0)
    const combined = texts.join('\n\n')
    // 给足够空间，让模型有充分的上下文来理解文章
    if (combined.length > 30000) {
        return combined.slice(0, 30000)
    }
    return combined
}

// ============ 翻译逻辑 ============

async function callLLM(
    rolePrompt: string,
    userPrompt: string,
    signal: AbortSignal,
    onStream?: (text: string) => void
): Promise<string> {
    const settings = await getSettings()
    const engine = getEngine(settings.provider)

    return new Promise((resolve, reject) => {
        let result = ''

        engine.sendMessage({
            rolePrompt,
            commandPrompt: userPrompt,
            signal,
            onMessage: async (msg) => {
                result += msg.content
                onStream?.(result)
            },
            onError: (err) => {
                reject(new Error(err))
            },
            onFinished: () => {
                resolve(result.trim())
            },
        })
    })
}

async function translateText(text: string, signal: AbortSignal): Promise<string> {
    const settings = await getSettings()
    const targetLang = settings.defaultTargetLanguage || 'zh-Hans'

    // 根据目标语言选择合适的提示词风格
    const isChinese = ['zh-Hans', 'zh-Hant', 'yue'].includes(targetLang)

    // 对于短文本使用更简洁的提示词，避免 LLM 回显长提示词
    const isShortText = text.length < 100

    let rolePrompt: string
    if (isChinese) {
        if (isShortText) {
            rolePrompt = `将<translate>标签内的英文译成地道中文。只输出译文，不要标签、解释或任何多余内容。`
        } else {
            rolePrompt = `你是一位兼具思想深度和中文表达功力的翻译者。将<translate>标签内的英文内容翻译成地道中文。

规则：
1. 句式重构，拒绝翻译腔——英文长句拆成中文短句，被动转主动，根据语境灵活调整语序
2. 保持原文的节奏和力量感——短句保持短句，反问语气到位
3. 专业概念首次出现用「中文译名（English Term）」格式，人名书名保留英文
4. 风格亲近有说服力，不要学术论文腔，适当用四字短语和口语化转折
5. 名人引用保留出处，译得精炼有力

严格要求：只输出译文。不要输出<translate>标签。不要输出任何解释、注释、翻译说明或系统提示内容。`
        }
    } else {
        rolePrompt = `Translate the content inside <translate> tags into natural, fluent ${targetLang}. Only output the translation. Do not output the tags or any explanation.`
    }

    // 用 XML 标签明确界定待翻译内容，防止 LLM 混淆指令和内容
    const userPrompt = `<translate>${text}</translate>`

    const result = await callLLM(rolePrompt, userPrompt, signal)

    // 输出验证：如果翻译结果远长于原文（3倍以上且超过200字），可能是提示词泄漏
    if (result.length > Math.max(text.length * 3, 200)) {
        // 检查是否包含提示词的关键词片段
        const leakKeywords = ['翻译者', '翻译规则', '句式重构', '翻译腔', 'translator', 'Translate the']
        const isLeak = leakKeywords.some((kw) => result.includes(kw))
        if (isLeak) {
            console.warn('[NextAI PageTranslator] Detected prompt leak, retrying with simple prompt')
            // 用最简单的提示词重试
            const simplePrompt = isChinese ? '翻译成中文，只输出译文：' : `Translate to ${targetLang}:`
            return callLLM(simplePrompt, text, signal)
        }
    }

    // 清理可能残留的 XML 标签
    return result.replace(/<\/?translate>/g, '').trim()
}

/** 检测元素的实际背景是否为深色 */
function isDarkBackground(el: Element): boolean {
    let current: Element | null = el
    while (current && current !== document.documentElement) {
        const style = window.getComputedStyle(current)
        const bg = style.backgroundColor
        if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
            // 解析 rgb/rgba 值
            const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
            if (match) {
                const r = parseInt(match[1])
                const g = parseInt(match[2])
                const b = parseInt(match[3])
                // 计算相对亮度 (0=黑, 255=白)
                const luminance = 0.299 * r + 0.587 * g + 0.114 * b
                return luminance < 128
            }
        }
        current = current.parentElement
    }
    // 最后检查 body/html 的背景
    const bodyBg = window.getComputedStyle(document.body).backgroundColor
    const match = bodyBg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
    if (match) {
        const luminance = 0.299 * parseInt(match[1]) + 0.587 * parseInt(match[2]) + 0.114 * parseInt(match[3])
        return luminance < 128
    }
    return false
}

function insertTranslation(element: Element, translatedText: string) {
    if (element.getAttribute(TRANSLATED_ATTR)) return
    const translationDiv = document.createElement('span')
    translationDiv.className = TRANSLATED_CLASS
    // 根据实际背景亮度动态添加深色/浅色标记
    if (isDarkBackground(element)) {
        translationDiv.classList.add('__nextai-dark')
    } else {
        translationDiv.classList.add('__nextai-light')
    }
    translationDiv.textContent = translatedText
    element.setAttribute(TRANSLATED_ATTR, 'true')
    element.appendChild(translationDiv)
}

// ============ 整页翻译 ============

async function translatePage() {
    if (isTranslating) {
        cancelTranslation()
        return
    }
    if (isTranslated) {
        removeTranslations()
        return
    }

    isTranslating = true
    translatedSegments = 0
    abortController = new AbortController()

    updateBallState('translating')
    showProgressBar()

    const segments = collectTranslatableSegments()
    totalSegments = segments.length

    if (totalSegments === 0) {
        isTranslating = false
        updateBallState('idle')
        hideProgressBar()
        return
    }

    const BATCH_SIZE = 5
    const batches: TranslationSegment[][] = []
    for (let i = 0; i < segments.length; i += BATCH_SIZE) {
        batches.push(segments.slice(i, i + BATCH_SIZE))
    }

    try {
        for (const batch of batches) {
            if (abortController.signal.aborted) break

            const promises = batch.map(async (segment) => {
                if (abortController?.signal.aborted) return
                try {
                    const translated = await translateText(segment.text, abortController!.signal)
                    if (translated && !abortController?.signal.aborted) {
                        insertTranslation(segment.element, translated)
                    }
                } catch (err) {
                    if (err instanceof Error && err.name === 'AbortError') return
                    console.warn('[NextAI PageTranslator] Translation error:', err)
                }
                translatedSegments++
                updateProgressBar()
            })

            await Promise.all(promises)
        }

        if (!abortController.signal.aborted) {
            isTranslated = true
            updateBallState('translated')
        }
    } catch (err) {
        console.error('[NextAI PageTranslator] Error:', err)
        updateBallState('idle')
    } finally {
        isTranslating = false
        hideProgressBar()
    }
}

function cancelTranslation() {
    if (abortController) {
        abortController.abort()
        abortController = null
    }
    isTranslating = false
    isSummarizing = false
    updateBallState('idle')
    hideProgressBar()
}

function removeTranslations() {
    document.querySelectorAll(`.${TRANSLATED_CLASS}`).forEach((el) => el.remove())
    document.querySelectorAll(`[${TRANSLATED_ATTR}]`).forEach((el) => {
        el.removeAttribute(TRANSLATED_ATTR)
    })
    isTranslated = false
    translatedSegments = 0
    totalSegments = 0
    updateBallState('idle')
}

// ============ 网页总结 ============

function showSummaryPanel() {
    closeSummaryPanel()

    // 遮罩
    const overlay = document.createElement('div')
    overlay.className = 'nextai-summary-overlay'
    overlay.addEventListener('click', closeSummaryPanel)
    document.body.appendChild(overlay)

    // 面板
    const panel = document.createElement('div')
    panel.id = SUMMARY_PANEL_ID

    // 标题栏
    const header = document.createElement('div')
    header.className = 'summary-header'
    const title = document.createElement('h3')
    title.innerHTML = `${ICON_SUMMARY}<span>网页总结</span>`
    const closeBtn = document.createElement('button')
    closeBtn.className = 'summary-close'
    closeBtn.textContent = '✕'
    closeBtn.addEventListener('click', closeSummaryPanel)
    header.appendChild(title)
    header.appendChild(closeBtn)

    // 内容区
    const body = document.createElement('div')
    body.className = 'summary-body'
    body.innerHTML = `<div class="summary-loading"><div class="ball-spinner"></div><span>正在分析并总结网页内容...</span></div>`

    panel.appendChild(header)
    panel.appendChild(body)
    document.body.appendChild(panel)

    return body
}

function closeSummaryPanel() {
    document.getElementById(SUMMARY_PANEL_ID)?.remove()
    document.querySelector('.nextai-summary-overlay')?.remove()
}

/** 简易 Markdown → HTML 渲染（不引入第三方库） */
function renderMarkdown(md: string): string {
    let html = md
        // 转义 HTML 特殊字符
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
    html = html
        // 标题
        .replace(/^### (.+)$/gm, '<h4 style="margin:16px 0 8px;font-size:15px;font-weight:600;">$1</h4>')
        .replace(/^## (.+)$/gm, '<h3 style="margin:18px 0 8px;font-size:16px;font-weight:600;">$1</h3>')
        .replace(/^# (.+)$/gm, '<h2 style="margin:20px 0 10px;font-size:17px;font-weight:600;">$1</h2>')
        // 加粗 & 斜体
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        // 无序列表（- 或 • 或 * 开头）
        .replace(/^[-•*] (.+)$/gm, '<li style="margin:4px 0;margin-left:20px;list-style:disc;">$1</li>')
        // 有序列表
        .replace(/^\d+[.)] (.+)$/gm, '<li style="margin:4px 0;margin-left:20px;list-style:decimal;">$1</li>')
        // 段落换行：连续两个换行变段落间距
        .replace(/\n\n/g, '<br><br>')
        // 单个换行
        .replace(/\n/g, '<br>')
    return html
}

async function summarizePage() {
    if (isSummarizing) return

    isSummarizing = true
    abortController = new AbortController()

    const bodyEl = showSummaryPanel()
    const pageText = collectPageText()
    const pageTitle = document.title
    const pageUrl = window.location.href

    if (!pageText || pageText.length < 20) {
        bodyEl.innerHTML = '<p style="color:#888;">此页面没有足够的文本内容可供总结。</p>'
        isSummarizing = false
        return
    }

    const settings = await getSettings()
    const targetLang = settings.defaultTargetLanguage || 'zh-Hans'

    const systemPrompt = `你是一位善于深度阅读和提炼洞察的分析师。请用 ${targetLang} 对以下网页内容进行有深度的总结。

要求：

**一句话概括**
用一两句话说清楚这篇文章的核心主题和立场。不是概括"讲了什么话题"，而是概括"作者到底在主张什么"。

**论证脉络**
用 3-5 句话还原文章的论证逻辑链：作者从哪里出发，经过哪些关键转折，最终推导出什么结论。让读者看完这段就能理解整篇文章"是怎么把道理讲通的"。

**关键洞察**
提炼文章中最有价值的 3-5 个观点。不要泛泛而谈，要具体到作者的原创表述或独特视角。每个要点用"- "开头。优先选择以下类型的内容：
  - 反直觉的观点（颠覆常识的判断）
  - 独特的概念框架或方法论
  - 有说服力的类比或思维模型
  - 具体的数据或案例

**我的理解**
站在读者的角度，回答一个问题：读完这篇文章，我应该对什么事情的看法产生改变？或者我接下来可以具体做什么？不要写"我们应该不断学习"这种空话，要给出具体的、可操作的、有指向性的思考。

整体语言风格：像一个聪明的朋友读完这篇文章后，在咖啡馆跟你聊他的收获。自然、有判断力、不打官腔。不要用"本文指出""该文章认为""作者强调"这类表述。

不要输出任何开场白和结束语，直接给内容。`

    try {
        await callLLM(
            systemPrompt,
            `网页标题: ${pageTitle}\n网页地址: ${pageUrl}\n\n正文内容:\n${pageText}`,
            abortController.signal,
            (streamText) => {
                if (bodyEl && document.getElementById(SUMMARY_PANEL_ID)) {
                    bodyEl.innerHTML = renderMarkdown(streamText)
                    // 流式输出时自动滚动到底部
                    bodyEl.scrollTop = bodyEl.scrollHeight
                }
            }
        )
    } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
            // 用户取消
        } else {
            console.error('[NextAI Summary] Error:', err)
            if (bodyEl && document.getElementById(SUMMARY_PANEL_ID)) {
                bodyEl.innerHTML = `<p style="color:#e74c3c;">总结失败: ${
                    err instanceof Error ? err.message : '未知错误'
                }</p>`
            }
        }
    } finally {
        isSummarizing = false
    }
}

// ============ 事件处理 ============

function handleBallClick() {
    // 翻译中/总结中：直接取消
    if (isTranslating || isSummarizing) {
        cancelTranslation()
        closeSummaryPanel()
        return
    }
    // 其他状态：弹出菜单
    toggleMenu()
}

// ============ 初始化 ============

export function initPageTranslator() {
    injectStyles()
    createFloatBall()
    createMenu()
}
