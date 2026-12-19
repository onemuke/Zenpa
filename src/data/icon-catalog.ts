export const ICON_LIBRARY = 'phosphor' as const

export const iconGroups = {
  daily: '生活', travel: '出行', leisure: '娱乐', finance: '收支', work: '工作', gear: '装备', brand: '品牌',
} as const
export type IconGroup = keyof typeof iconGroups

export const iconColors = {
  amber: { label: '琥珀', ink: '#683b04', tint: '#ffe6a3', chart: '#dc9f29' },
  blue: { label: '雾蓝', ink: '#124270', tint: '#c6e9ff', chart: '#498ce2' },
  teal: { label: '青瓷', ink: '#0d5356', tint: '#bdeee6', chart: '#3b9e9b' },
  plum: { label: '浅紫', ink: '#4d2e76', tint: '#ead9ff', chart: '#946bce' },
  rose: { label: '豆沙', ink: '#76284a', tint: '#ffd5e3', chart: '#ce6995' },
  clay: { label: '陶土', ink: '#772f18', tint: '#ffdac1', chart: '#d17a50' },
  olive: { label: '橄榄', ink: '#455411', tint: '#ebf1b6', chart: '#8d9e3a' },
  jade: { label: '松绿', ink: '#125235', tint: '#c9f0d4', chart: '#479c6d' },
  slate: { label: '石灰', ink: '#343d4e', tint: '#dee6f0', chart: '#7b8aa8' },
  cocoa: { label: '可可', ink: '#60391f', tint: '#f5ddc8', chart: '#b78058' },
} as const
export type IconColor = keyof typeof iconColors

type IconEntry = [label: string, group: IconGroup, color: IconColor, keywords: string]

export const iconCatalog = {
  utensils: ['餐饮', 'daily', 'amber', '餐具 美食 中式餐饮 米饭 午餐 晚餐 中餐 food dining meal'],
  coffee: ['咖啡', 'daily', 'cocoa', '饮料 拿铁 下午茶 coffee drink tea'],
  basket: ['购物篮', 'daily', 'teal', '超市 日用 采购 日用品 basket grocery'],
  bag: ['JUNES 购物袋', 'daily', 'rose', '购物 商场 商店 shopping bag JUNES 购物袋'],
  'bag-classic': ['购物袋', 'daily', 'rose', '购物 商场 商店 shopping bag'],
  shirt: ['八十神校服', 'daily', 'plum', '衣服 穿搭 衣物 shirt clothes 八十神校服'],
  'shirt-classic': ['服装', 'daily', 'plum', '衣服 穿搭 衣物 shirt clothes'],
  home: ['房屋', 'daily', 'clay', '居住 房租 房贷 住宿 home house rent'],
  heart: ['健康', 'daily', 'rose', '医疗 医药 药品 health medical heart'],
  pet: ['宠物狗', 'daily', 'amber', '喂养 猫粮 狗粮 狗狗 dog pet'],
  paw: ['爪印', 'daily', 'cocoa', '宠物 小猫 小狗 dog cat paw'],
  pill: ['回血药水', 'daily', 'teal', '医疗 药丸 看病 medicine pill pharmacy 回血药水'],
  'pill-classic': ['药品', 'daily', 'teal', '医疗 药丸 看病 medicine pill pharmacy'],
  cart: ['购物车', 'daily', 'jade', '网购 电商 超市 cart shop'],
  bus: ['公交', 'travel', 'blue', '交通 大巴 公共汽车 bus transit'],
  train: ['地铁', 'travel', 'teal', '轨道 轻轨 高铁 火车 train subway metro'],
  car: ['小米 SU7 Ultra', 'travel', 'slate', '打车 出租车 加油 用车 car taxi fuel 小米 SU7 Ultra'],
  'car-classic': ['汽车', 'travel', 'slate', '打车 出租车 加油 用车 car taxi fuel'],
  plane: ['飞机', 'travel', 'blue', '机票 航班 旅行 出差 airplane flight'],
  bicycle: ['自行车', 'travel', 'olive', '骑行 单车 运动 bike bicycle cycle'],
  suitcase: ['行李箱', 'travel', 'cocoa', '旅游 行李 出差 luggage suitcase trip'],
  game: ['游戏', 'leisure', 'plum', '游戏机 手柄 娱乐 game controller'],
  music: ['音乐', 'leisure', 'plum', '音乐唱片 黑胶 唱片 听歌 演出 演唱会 music note concert'],
  film: ['影片', 'leisure', 'rose', '电影 视频 影院 television cinema movie'],
  dumbbell: ['健身', 'leisure', 'teal', '运动 训练 哑铃 dumbbell fitness gym'],
  gift: ['礼物', 'leisure', 'amber', '礼包 奖金 节日 送礼 gift prize'],
  sparkles: ['星星', 'leisure', 'plum', '星光 收藏 装饰 star sparkle'],
  wallet: ['钱包', 'finance', 'jade', '电子钱包 收入 收支 wallet'],
  bank: ['银行', 'finance', 'blue', '储蓄 银行卡 存款 bank accounts'],
  credit: ['信用卡', 'finance', 'plum', '刷卡 额度 card credit'],
  cash: ['现金', 'finance', 'jade', '纸币 付款 钱 money cash'],
  return: ['回款', 'finance', 'teal', '退款 报销 返现 refund return reimbursement'],
  repeat: ['循环', 'finance', 'teal', '订阅 会员 续费 自动扣款 repeat subscription'],
  receipt: ['收据', 'finance', 'slate', '账单 小票 凭证 receipt bill'],
  piggy: ['储蓄罐', 'finance', 'rose', '存钱 储蓄 saving piggy'],
  briefcase: ['公文包', 'work', 'jade', '工作 工资 项目 商务 职业 briefcase work salary'],
  laptop: ['电脑', 'work', 'blue', '兼职 副业 数码 开发 桌面 laptop freelance'],
  book: ['书本', 'work', 'olive', '学习 教育 账本 书籍 book education'],
  cloud: ['云端', 'work', 'blue', '存储 网络 云盘 cloud hosting'],
  phone: ['iPhone Pro', 'work', 'teal', '数码 通讯 mobile phone iPhone Pro'],
  'phone-classic': ['手机', 'work', 'teal', '数码 通讯 mobile phone'],
  pencil: ['铅笔', 'work', 'cocoa', '绘画 设计 写字 文具 design pen pencil'],
  camera: ['相机', 'work', 'plum', '拍摄 摄影 camera photo'],
  zap: ['闪电', 'work', 'amber', '能量 水电 lightning energy'],
  more: ['其他', 'work', 'slate', '通用 更多 未分类 other misc'],
  'ai': ['AI 芯片', 'work', 'amber', 'ai AI 芯片'],
  'cartridge': ['游戏卡带', 'leisure', 'teal', 'cartridge 游戏卡带'],
  'box': ['杂物纸箱', 'daily', 'blue', 'box 杂物纸箱'],
  'charity': ['公益', 'daily', 'clay', 'charity 公益'],
  'fog': ['迷雾', 'leisure', 'plum', 'fog 迷雾'],
  'rocket': ['副业火箭', 'work', 'rose', 'rocket 副业火箭'],
  'rideshare': ['顺风车', 'travel', 'amber', 'rideshare 顺风车'],
  'resale': ['二手交易', 'finance', 'teal', 'resale 二手交易'],
  'envelope': ['礼金红包', 'finance', 'blue', 'envelope 礼金红包'],
  'noodles': ['面条', 'daily', 'clay', 'noodles 面条'],
  'dumpling': ['馄饨', 'daily', 'plum', 'dumpling 馄饨'],
  'skewer': ['路边摊', 'daily', 'rose', 'skewer 路边摊'],
  'takeout': ['外卖', 'daily', 'amber', 'takeout 外卖'],
  'drink': ['瓶装饮料', 'daily', 'teal', 'drink 瓶装饮料'],
  'haircut': ['理发', 'daily', 'blue', 'haircut 理发'],
  'tissue': ['纸巾', 'daily', 'clay', 'tissue 纸巾'],
  'parcel': ['快递', 'daily', 'plum', 'parcel 快递'],
  'highway': ['高速费', 'travel', 'rose', 'highway 高速费'],
  'parking': ['停车费', 'travel', 'amber', 'parking 停车费'],
  'charger': ['充电费', 'travel', 'teal', 'charger 充电费'],
  'insurance': ['汽车保险', 'travel', 'blue', 'insurance 汽车保险'],
  'repair': ['维修保养', 'travel', 'clay', 'repair 维修保养'],
  'wash': ['洗车', 'travel', 'plum', 'wash 洗车'],
  'fuel': ['加油', 'travel', 'rose', 'fuel 加油'],
  'etc': ['ETC', 'travel', 'amber', 'etc ETC'],
  'desktop': ['ROG 主机', 'gear', 'teal', 'desktop 台式主机 ROG 主机'],
  'desktop-classic': ['台式主机', 'gear', 'teal', 'desktop 台式主机'],
  'cpu': ['处理器', 'gear', 'blue', 'cpu 处理器'],
  'gpu': ['显卡', 'gear', 'clay', 'gpu 显卡'],
  'mainboard': ['主板', 'gear', 'plum', 'mainboard 主板'],
  'ram': ['内存条', 'gear', 'rose', 'ram 内存条'],
  'ssd': ['固态硬盘', 'gear', 'amber', 'ssd 固态硬盘'],
  'psu': ['电源', 'gear', 'teal', 'psu 电源'],
  'cooler': ['散热器', 'gear', 'blue', 'cooler 散热器'],
  'monitor': ['显示器', 'gear', 'clay', 'monitor 显示器'],
  'keyboard': ['机械键盘', 'gear', 'plum', 'keyboard 键盘 机械键盘'],
  'keyboard-classic': ['键盘', 'gear', 'plum', 'keyboard 键盘'],
  'mouse': ['鼠标', 'gear', 'rose', 'mouse 鼠标'],
  'headphones': ['耳机', 'gear', 'amber', 'headphones 耳机'],
  'handheld': ['掌机', 'gear', 'teal', 'handheld 掌机'],
  'console': ['PS5', 'gear', 'blue', 'console 家用游戏机 PS5'],
  'console-classic': ['家用游戏机', 'gear', 'blue', 'console 家用游戏机'],
  'watch': ['智能手表', 'gear', 'clay', 'watch 智能手表'],
  'vacuum': ['扫地机器人', 'gear', 'plum', 'vacuum 扫地机器人'],
  'breakfast': ['早餐', 'daily', 'amber', '早饭 包子 豆浆'],
  'hotpot': ['火锅', 'daily', 'rose', '涮肉 麻辣 烫锅'],
  'milk-tea': ['奶茶', 'daily', 'cocoa', '珍珠奶茶 茶饮 波霸'],
  'fruit': ['水果', 'daily', 'jade', '苹果 香蕉 鲜果'],
  'snack': ['零食', 'daily', 'amber', '薯片 膨化食品 小吃'],
  'cake': ['蛋糕', 'daily', 'rose', '甜品 甜点 生日'],
  'beer': ['啤酒', 'daily', 'clay', '酒水 酒 饮酒'],
  'produce': ['买菜', 'daily', 'olive', '菜市场 生鲜 蔬菜'],
  'water-bill': ['水费', 'daily', 'blue', '自来水 用水 水表'],
  'electric-bill': ['电费', 'daily', 'amber', '用电 电表 电力'],
  'gas-bill': ['燃气费', 'daily', 'teal', '天然气 煤气 燃气'],
  'broadband': ['宽带', 'daily', 'blue', '网费 网络 光纤 上网'],
  'mobile-bill': ['话费', 'daily', 'jade', '电话费 通信 手机充值 流量'],
  'furniture': ['家具', 'daily', 'clay', '沙发 家居 装修'],
  'appliance': ['家电', 'daily', 'amber', '洗衣机 电器'],
  'game-topup': ['游戏充值', 'leisure', 'teal', '氪金 点券 充值'],
  'game-disc': ['游戏光盘', 'leisure', 'amber', '光碟 光盘 实体游戏'],
  'digital-game': ['数字游戏', 'leisure', 'blue', '游戏购买 下载 电子版'],
  'tablet': ['平板电脑', 'gear', 'plum', '平板 iPad'],
  'router': ['路由器', 'gear', 'blue', '无线 WiFi 网络设备'],
  'power-bank': ['充电宝', 'gear', 'amber', '移动电源 充电器'],
  'sneaker': ['鞋子', 'daily', 'cocoa', '球鞋 运动鞋 鞋靴 shoes'],
  'backpack': ['背包', 'daily', 'slate', '书包 双肩包 箱包'],
  'glasses': ['眼镜', 'daily', 'rose', '配镜 镜框 近视'],
  'skincare': ['护肤', 'daily', 'rose', '护肤品 美妆 洗护'],
  'hospital': ['医院', 'daily', 'clay', '看病 门诊 挂号 医疗'],
  'basketball': ['篮球', 'leisure', 'amber', '打球 篮球场 运动'],
  'brand-chatgpt': ['ChatGPT', 'brand', 'jade', 'chatgpt|chat gpt|gpt|openai'],
  'brand-gemini': ['Gemini', 'brand', 'blue', 'gemini|google ai|google one'],
  'brand-claude': ['Claude', 'brand', 'clay', 'claude|anthropic'],
  'brand-perplexity': ['Perplexity', 'brand', 'teal', 'perplexity'],
  'brand-youtube': ['YouTube', 'brand', 'rose', 'youtube|you tube|yt premium|油管'],
  'brand-netflix': ['Netflix', 'brand', 'rose', 'netflix|奈飞|网飞'],
  'brand-spotify': ['Spotify', 'brand', 'jade', 'spotify'],
  'brand-bilibili': ['B站', 'brand', 'rose', 'b站|bilibili|哔哩哔哩'],
  'brand-qqmusic': ['QQ音乐', 'brand', 'olive', 'qq音乐|qq music|绿钻'],
  'brand-netease': ['网易云音乐', 'brand', 'rose', '网易云|netease cloud music|云音乐'],
  'brand-tencentvideo': ['腾讯视频', 'brand', 'amber', '腾讯视频|tencent video|wetv'],
  'brand-iqiyi': ['爱奇艺', 'brand', 'jade', '爱奇艺|iqiyi'],
  'brand-weread': ['微信读书', 'brand', 'blue', '微信读书|weread|we read'],
  'brand-playstation': ['PlayStation', 'brand', 'blue', 'playstation|play station|ps plus|ps+|psn'],
  'brand-nintendo': ['Nintendo Switch', 'brand', 'rose', 'nintendo|任天堂|switch online|nso'],
  'brand-steam': ['Steam', 'brand', 'blue', 'steam'],
  'brand-apple': ['Apple / iCloud', 'brand', 'blue', 'apple|icloud|苹果'],
  'brand-github': ['GitHub', 'brand', 'slate', 'github|git hub'],
  'brand-x': ['X', 'brand', 'slate', 'x premium|x pro|x会员|x 会员|twitter|推特'],
  'brand-notion': ['Notion', 'brand', 'slate', 'notion'],
  'brand-wechatpay': ['微信支付', 'brand', 'jade', '微信支付|微信钱包|wechat pay|wechatpay|weixin pay'],
  'brand-alipay': ['支付宝', 'brand', 'blue', '支付宝|alipay'],
  'brand-unionpay': ['银联', 'brand', 'teal', '银联|云闪付|unionpay|union pay'],
  'brand-jd': ['京东', 'brand', 'rose', '京东|jd|jingdong'],
  'brand-taobao': ['淘宝', 'brand', 'clay', '淘宝|taobao|88vip'],
  'brand-meituan': ['美团', 'brand', 'amber', '美团|meituan'],
  'brand-pinduoduo': ['拼多多', 'brand', 'rose', '拼多多|pinduoduo|pdd'],
} as const satisfies Record<string, IconEntry>

export type RecordIconId = keyof typeof iconCatalog
export type BrandIconId = Extract<RecordIconId, `brand-${string}`>
export const iconKeys = Object.keys(iconCatalog) as RecordIconId[]

export function isBrandIcon(id: RecordIconId): id is BrandIconId {
  return iconCatalog[id][1] === 'brand'
}

export interface IconAppearance {
  icon?: string
  iconLibrary?: typeof ICON_LIBRARY
  color?: IconColor
}

export function isRecordIcon(value: unknown): value is RecordIconId {
  return typeof value === 'string' && Object.hasOwn(iconCatalog, value)
}

export function isIconColor(value: unknown): value is IconColor {
  return typeof value === 'string' && Object.hasOwn(iconColors, value)
}

export function resolveIcon(appearance?: IconAppearance, fallback: RecordIconId = 'more') {
  const id = isRecordIcon(appearance?.icon) ? appearance.icon : fallback
  const metadata = iconCatalog[id]
  const color = isIconColor(appearance?.color) ? appearance.color : metadata[2]
  return { id, color, palette: iconColors[color], label: metadata[0] }
}

export function categoryIconFallback(type?: 'expense' | 'income'): RecordIconId {
  return type === 'income' ? 'wallet' : 'more'
}
