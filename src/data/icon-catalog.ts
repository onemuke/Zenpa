export const ICON_LIBRARY = 'phosphor' as const

export const iconGroups = {
  daily: '生活', travel: '出行', leisure: '娱乐', finance: '收支', work: '工作',
} as const
export type IconGroup = keyof typeof iconGroups

export const iconColors = {
  amber: { label: '琥珀', ink: '#805717', tint: '#fbf0d4', chart: '#c79b45' },
  blue: { label: '雾蓝', ink: '#365d87', tint: '#eaf1fa', chart: '#7295bf' },
  teal: { label: '青瓷', ink: '#25666a', tint: '#e1f1f0', chart: '#639b9a' },
  plum: { label: '浅紫', ink: '#64508d', tint: '#f0eafa', chart: '#9c87bd' },
  rose: { label: '豆沙', ink: '#8c485f', tint: '#faeaf0', chart: '#bc7f94' },
  clay: { label: '陶土', ink: '#8f4e35', tint: '#f9eae1', chart: '#c28268' },
  olive: { label: '橄榄', ink: '#58662d', tint: '#eff3df', chart: '#8c9b58' },
  jade: { label: '松绿', ink: '#2b664c', tint: '#e5f2e9', chart: '#649b7f' },
  slate: { label: '石灰', ink: '#525968', tint: '#eef0f4', chart: '#8f99ab' },
  cocoa: { label: '可可', ink: '#72533e', tint: '#f4ebe4', chart: '#aa8971' },
} as const
export type IconColor = keyof typeof iconColors

type IconEntry = [label: string, group: IconGroup, color: IconColor, keywords: string]

export const iconCatalog = {
  utensils: ['餐饮', 'daily', 'amber', '餐具 美食 早餐 午餐 晚餐 外卖 food dining meal'],
  coffee: ['咖啡', 'daily', 'cocoa', '饮料 拿铁 奶茶 下午茶 coffee drink tea'],
  basket: ['购物篮', 'daily', 'teal', '超市 日用品 买菜 basket grocery'],
  bag: ['购物袋', 'daily', 'rose', '购物 商场 商店 shopping bag'],
  shirt: ['服装', 'daily', 'plum', '衣服 穿搭 衣物 shoes shirt clothes'],
  home: ['房屋', 'daily', 'clay', '居住 房租 房贷 住宿 home house rent'],
  heart: ['健康', 'daily', 'rose', '医疗 医药 医院 药品 health medical heart'],
  pet: ['宠物狗', 'daily', 'amber', '喂养 猫粮 狗粮 狗狗 dog pet'],
  paw: ['爪印', 'daily', 'cocoa', '宠物 小猫 小狗 dog cat paw'],
  pill: ['药品', 'daily', 'teal', '医疗 药丸 看病 medicine pill pharmacy'],
  cart: ['购物车', 'daily', 'jade', '网购 电商 超市 cart shop'],
  bus: ['公交', 'travel', 'blue', '交通 大巴 公共汽车 bus transit'],
  train: ['地铁', 'travel', 'teal', '轨道 轻轨 高铁 火车 train subway metro'],
  car: ['汽车', 'travel', 'slate', '打车 出租车 加油 用车 car taxi fuel'],
  plane: ['飞机', 'travel', 'blue', '机票 航班 旅行 出差 airplane flight'],
  bicycle: ['自行车', 'travel', 'olive', '骑行 单车 运动 bike bicycle cycle'],
  suitcase: ['行李箱', 'travel', 'cocoa', '旅游 行李 出差 luggage suitcase trip'],
  game: ['游戏', 'leisure', 'plum', '游戏机 手柄 娱乐 game controller'],
  music: ['音乐', 'leisure', 'plum', '听歌 演出 演唱会 music note concert'],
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
  phone: ['手机', 'work', 'teal', '数码 通讯 话费 微信 支付宝 mobile phone'],
  pencil: ['铅笔', 'work', 'cocoa', '绘画 设计 写字 文具 design pen pencil'],
  camera: ['相机', 'work', 'plum', '拍摄 摄影 camera photo'],
  zap: ['闪电', 'work', 'amber', '能量 水电 电费 lightning energy'],
  more: ['其他', 'work', 'slate', '通用 更多 未分类 other misc'],
} as const satisfies Record<string, IconEntry>

export type RecordIconId = keyof typeof iconCatalog
export const iconKeys = Object.keys(iconCatalog) as RecordIconId[]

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
