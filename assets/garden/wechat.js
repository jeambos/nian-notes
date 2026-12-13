import { getDefaultShareImageUrl, SITE_DESCRIPTION, SITE_NAME } from './site-config.js';

export const DEFAULT_SHARE_IMAGE = getDefaultShareImageUrl();

export function isWeChatBrowser() {
  return /MicroMessenger/i.test(navigator.userAgent || '');
}

function lockWeChatFontSize() {
  if (!isWeChatBrowser()) return;

  const resetFont = () => {
    try {
      if (window.WeixinJSBridge && typeof window.WeixinJSBridge.invoke === 'function') {
        window.WeixinJSBridge.invoke('setFontSizeCallback', { fontSize: 0 });
        window.WeixinJSBridge.on('menu:setfont', () => {
          window.WeixinJSBridge.invoke('setFontSizeCallback', { fontSize: 0 });
        });
      }
    } catch {
      // ignore if WeixinJSBridge API is restricted
    }
  };

  if (typeof window.WeixinJSBridge === 'object' && typeof window.WeixinJSBridge.invoke === 'function') {
    resetFont();
  } else {
    document.addEventListener('WeixinJSBridgeReady', resetFont, false);
  }
}

/**
 * Keeps the writing shell cleanly sized above the iOS/Android WeChat virtual keyboard
 * and resets viewport scroll drift when the keyboard closes.
 */
function setupWeChatViewportGuard() {
  const vv = window.visualViewport;
  if (!vv) return;

  const syncHeight = () => {
    const h = Math.round(vv.height);
    if (h > 200) {
      document.documentElement.style.setProperty('--vvh', `${h}px`);
    }
  };

  syncHeight();
  vv.addEventListener('resize', syncHeight);
  vv.addEventListener('scroll', syncHeight);

  // iOS WeChat WKWebView sometimes leaves a blank band after input blur
  document.addEventListener(
    'focusout',
    () => {
      if (!isWeChatBrowser()) return;
      setTimeout(() => {
        if (!document.activeElement || document.activeElement === document.body) {
          window.scrollTo({ top: Math.max(0, window.scrollY), behavior: 'instant' });
          syncHeight();
        }
      }, 120);
    },
    true
  );
}

export function initWeChatRuntime({ lockFontSize = true, keyboardFix = false } = {}) {
  if (isWeChatBrowser()) {
    document.documentElement.classList.add('is-wechat');
    if (lockFontSize) lockWeChatFontSize();
  }
  if (keyboardFix) {
    setupWeChatViewportGuard();
  }
}

/**
 * Ensures an element works cleanly as a plain-text editable surface even on older
 * Android WeChat XWeb or iOS WKWebView builds that lack `contenteditable="plaintext-only"`.
 */
export function ensurePlainTextEditable(el) {
  if (!el) return;
  if (el.contentEditable !== 'plaintext-only') {
    el.setAttribute('contenteditable', 'true');
    el.addEventListener('beforeinput', (e) => {
      if (e.inputType && e.inputType.startsWith('format')) {
        e.preventDefault();
      }
    });
  }
}

function upsertMeta(selector, attrName, attrVal, content) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrVal);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

let jssdkDisabled = false;
let jssdkScriptPromise = null;
let configuredUrl = '';
let pendingSharePayload = null;

function loadWxSdkScript() {
  if (window.wx && typeof window.wx.config === 'function') {
    return Promise.resolve(window.wx);
  }
  if (jssdkScriptPromise) return jssdkScriptPromise;
  jssdkScriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
    s.async = true;
    s.onload = () => (window.wx ? resolve(window.wx) : reject(new Error('wx missing')));
    s.onerror = () => reject(new Error('wx sdk load failed'));
    document.head.appendChild(s);
  });
  return jssdkScriptPromise;
}

function applyWxShareData(wx, payload) {
  if (!wx || !payload) return;
  const shareObj = {
    title: payload.title,
    desc: payload.description,
    link: payload.url,
    imgUrl: payload.image,
  };
  if (typeof wx.updateAppMessageShareData === 'function') {
    wx.updateAppMessageShareData(shareObj);
  }
  if (typeof wx.updateTimelineShareData === 'function') {
    wx.updateTimelineShareData({
      title: payload.title,
      link: payload.url,
      imgUrl: payload.image,
    });
  }
}

async function syncWeChatJsSdk(payload) {
  if (!isWeChatBrowser() || jssdkDisabled) return;
  pendingSharePayload = payload;
  const pageUrl = window.location.href.split('#')[0];

  if (configuredUrl === pageUrl && window.wx) {
    window.wx.ready(() => applyWxShareData(window.wx, pendingSharePayload));
    return;
  }

  try {
    const res = await fetch(`/nian/api/wechat/jssdk?url=${encodeURIComponent(pageUrl)}`, {
      credentials: 'same-origin',
    });
    if (!res.ok) return;
    const cfg = await res.json();
    if (!cfg?.enabled) {
      jssdkDisabled = true;
      return;
    }

    const wx = await loadWxSdkScript();
    configuredUrl = pageUrl;
    wx.config({
      debug: false,
      appId: cfg.appId,
      timestamp: cfg.timestamp,
      nonceStr: cfg.nonceStr,
      signature: cfg.signature,
      jsApiList: ['updateAppMessageShareData', 'updateTimelineShareData'],
    });
    wx.ready(() => applyWxShareData(wx, pendingSharePayload));
  } catch {
    // Silent fallback to SSR Open Graph / itemprop meta tags
  }
}

export function updateShareMeta({
  title = SITE_NAME,
  docTitle = '',
  description = SITE_DESCRIPTION,
  url = window.location.href.split('#')[0],
  image = getDefaultShareImageUrl(),
} = {}) {
  const payload = {
    title: String(title || SITE_NAME),
    description: String(description || SITE_DESCRIPTION),
    url: String(url || window.location.href.split('#')[0]),
    image: String(image || getDefaultShareImageUrl()),
  };

  document.title = docTitle ? String(docTitle) : payload.title;
  upsertMeta('meta[name="description"]', 'name', 'description', payload.description);
  upsertMeta('meta[itemprop="name"]', 'itemprop', 'name', payload.title);
  upsertMeta('meta[itemprop="description"]', 'itemprop', 'description', payload.description);
  upsertMeta('meta[itemprop="image"]', 'itemprop', 'image', payload.image);
  upsertMeta('meta[property="og:title"]', 'property', 'og:title', payload.title);
  upsertMeta('meta[property="og:description"]', 'property', 'og:description', payload.description);
  upsertMeta('meta[property="og:image"]', 'property', 'og:image', payload.image);
  upsertMeta('meta[property="og:url"]', 'property', 'og:url', payload.url);
  upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', payload.title);
  upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', payload.description);
  upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', payload.image);

  syncWeChatJsSdk(payload);
}
