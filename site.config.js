/**
 * 「念」通用站点配置模板
 *
 * 使用方法：
 * 1. 复制本文件为 `site.config.js`（或直接修改 `site.config.js`）。
 * 2. 按需填写你的站点名称、域名、时区、发信地址等个性化信息。
 * 3. 运行 `node scripts/prepare-deploy.mjs` 后即可部署到 Cloudflare Workers。
 */
export default {
  site: {
    // 站点名称与简称（显示在页面标题、分享卡片、邮件与 PWA 应用名称中）
    name: '念',
    shortName: '念',
    writeTitle: '写',
    lang: 'zh-CN',

    // 站点简介与书写端描述
    description: '一册随时间自然生长的极简纯文字思考笔记。',
    writeDescription: '随时落笔的一页空白圆点纸 · 念',
    pwaDescription: '随时随地记录无干扰的新思考',

    // 站点规范访问地址（例如 'https://notes.example.com'，不含末尾斜杠）
    // 留空时将自动使用当前请求的域名
    origin: '',
    // 展示用域名（留空时自动从 origin 或请求域名提取）
    hostDisplay: '',
    // 邮件落款域名（留空时自动从 origin 或请求域名提取）
    domainDisplay: '',

    // 顶栏 Logo 风格：
    // - 'nian-svg'：使用默认手绘「念」字 SVG
    // - 'text'：直接用站点名称文字作为抬头（自定义站名时推荐）
    // - 'image'：使用后台上传的自定义 Logo 图片
    logo: {
      mode: 'nian-svg',
      customSvg: '',
      invertInDark: false,
    },

    // 默认分享图与站点图标路径（相对路径会自动拼接站点 origin）
    shareImage: '/nian/assets/icons/nian-icon-512.png',
    icons: {
      favicon64: '/nian/assets/icons/nian-favicon-64.png',
      icon180: '/nian/assets/icons/nian-icon-180.png',
      icon192: '/nian/assets/icons/nian-icon-192.png',
      icon512: '/nian/assets/icons/nian-icon-512.png',
      desktop512: '/nian/assets/icons/nian-desktop-512.png',
      splash512: '/nian/assets/icons/nian-splash-512.png',
      svg: '/nian/assets/icons/nian-icon.svg',
    },
  },

  // 时区配置（东八区 UTC+8 = +480 分钟；UTC+0 = 0；美东 UTC-5 = -300）
  timezone: {
    offsetMinutes: 480,
    iana: 'Asia/Shanghai',
    label: 'UTC+8',
  },

  // 路由与入口配置
  routing: {
    // 'nian'：根路径 '/' 自动跳转至 /nian（独立部署推荐）
    // 'landing'：保留根目录自定义 index.html 作为主站入口页，笔记位于 /nian
    rootMode: 'nian',
    // 是否保留 /garden -> /nian 兼容重定向
    legacyGardenRedirect: false,
  },

  // 外观互动与功能策略（可在管理员「站点外观与策略」后台实时覆盖）
  features: {
    // 顶部偶发自然微景（飘叶/微风/雨雪/微萤）
    ambientHeader: true,
    // 表情渲染风格：'ink-wash'（36 枚原创水墨淡彩）| 'ink-line'（36 枚纸墨细线）| 'native'（系统原生）| 'off'（关闭）
    emojiStyle: 'ink-wash',
    // 站点默认 9 个表情槽位（每位作者可在个人设置中从 36 枚里任选 9 枚）
    defaultEmojiSlots: ['hug', 'kiss', 'pleading', 'sob', 'sigh', 'shy', 'heart', 'broken-heart', 'grin'],
    customEmojiImages: {},
  },

  // 首页未登录访客提示横幅（为新站长预置通用温和文案，可在后台随时修改或关闭）
  guestBanner: {
    enabled: true,
    title: '落笔 · 进入写作',
    description: '如果你是本站作者，可由此进入空白纸页记录此刻的想法。',
    href: '/nian/write/?new=1',
  },

  // 阅读首页底部配置
  footer: {
    showHomeLink: 'auto',
    homeLinkText: '回到全站首页',
    homeLinkUrl: '/',
    customText: '',
  },

  // 访问可见性策略
  privacy: {
    // 'public_plaza'：公开广场（默认）| 'private_site'：纯私密空间（仅登录可读）
    siteVisibility: 'public_plaza',
    // 新建主题标签默认是否在广场公开
    defaultTagPublic: true,
  },

  // 邮件与一次性验证码配置（仅在配置了 RESEND_API_KEY Secret 时生效，不配置可留空）
  email: {
    // 默认发件人（需在 Resend 验证对应域名；亦可改由环境变量 RESEND_FROM 注入）
    defaultFrom: '',
    // 登录验证码邮件标题模板，支持变量：{siteName}、{hostDisplay}、{domainDisplay}、{code}
    otpSubject: '「{siteName}」登录验证码：{code}',
    // 验证码邮件末尾安全提示
    otpIgnoreNotice: '如果这不是你的操作，请忽略此邮件。',
    // 邮件落款签名模板，支持变量：{siteName}、{hostDisplay}、{domainDisplay}
    signature: '—— {siteName}',
  },

  // 周报与日报邮件配置
  digest: {
    // 抬头右侧展示的品牌域名（留空时自动使用站点域名）
    brandHost: '',
    // 周报邮件标题模板（变量：{siteName}、{noteCount}、{charCount}、{rangeLabel}）
    subjectTemplate: '你没来的这一周，有{noteCount}条，共{charCount}字笔记在「{siteName}」等着你',
    // 日报邮件标题模板（变量：{siteName}、{noteCount}、{charCount}、{rangeLabel}）
    dailySubjectTemplate: '{rangeLabel}，有{noteCount}条，共{charCount}字笔记在「{siteName}」等着你',
    // 自定义周报卷首语数组；留空数组则使用内置默认卷首语
    epigraphs: [],
    // 自定义日报卷首语数组；留空数组则使用内置默认卷首语
    dailyEpigraphs: [],
  },

  // 鉴权、小圈子上限与注册默认值（可在后台「站点外观与策略」实时调整）
  auth: {
    defaultEnvAdminName: '管理员',
    // 私人小圈子默认 12 人上限（对应 12 种专属代表色）；若调大超过 12 自动允许代表色复用
    maxUsers: 12,
    // 新作者注册模式：'closed'（仅管理员添加）| 'invite'（邀请链接注册）| 'open'（开放注册）
    registrationMode: 'closed',
    // 新作者是否默认开启「仅看自己」隔离模式
    defaultIsolation: true,
  },

  login: {
    // 登录页是否展示作者快捷头像选择栏（私密站点默认隐藏以防暴露作者列表）
    showAuthorPicker: true,
  },

  setup: {
    usernamePlaceholder: '登录账号（如 admin）',
    legacyBackfillOwner: '',
  },

  // 本地运维脚本使用的 Cloudflare D1 数据库名称（与 wrangler.jsonc 中 database_name 保持一致）
  database: {
    name: 'nian-db',
  },
};
