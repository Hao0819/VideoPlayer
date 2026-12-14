/**
 * 设计规范,抄自 UI 设计稿「视觉规范」一节。
 * 所有页面只从这里取值,不要在组件里写死颜色。
 * 设计稿:https://claude.ai/artifact/1tueAs9ahpMmcw2PnvydAV
 */

export const colors = {
  /** 页面背景 */
  background: '#0E1014',
  /** 卡片 */
  card: '#181B21',
  /** 底部标签栏 */
  tabBar: '#12151A',
  /** 边框 */
  border: '#2A2F38',
  /** 主文字 */
  textPrimary: '#F3F4F6',
  /** 次文字 */
  textSecondary: '#A3A9B5',
  /** 强调色 */
  accent: '#FF8A4C',
  /** 危险操作 */
  danger: '#FF7A7A',
  /** 强调色上的文字 */
  onAccent: '#1A0E06',
} as const;

export const radius = {
  card: 14,
  button: 14,
  /** 底部弹层顶部圆角 */
  sheet: 20,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** 最小点击区域,设计稿要求 44 × 44 */
export const MIN_TOUCH = 44;

export const fontSize = {
  /** 资源库大标题 */
  display: 28,
  title: 24,
  heading: 17,
  body: 15,
  /** 筛选胶囊、文字按钮 */
  chip: 14,
  label: 13,
  /** 卡片上的计数等次要信息 */
  meta: 12,
  caption: 11,
} as const;

/** 设计稿基准尺寸,写布局时的参照 */
export const DESIGN_SIZE = { width: 390, height: 844 } as const;
