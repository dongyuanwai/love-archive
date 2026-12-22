import { isShow } from './mood-entries'

interface TabBarInstance {
  setData(data: { selected: number; isShow: boolean } | { sheetOpen: boolean; createMenuVisible: false }): void
}

interface PageWithTabBar {
  route?: string
  getTabBar?: (callback?: (tabBar: TabBarInstance) => void) => TabBarInstance | undefined
}

const tabRoutes = [
  'pages/index/index',
  'pages/anniversary/index',
  'pages/insights/index',
  'pages/profile/index',
]

const updateTabBar = (apply: (tabBar: TabBarInstance, selected: number) => void) => {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1] as unknown as PageWithTabBar | undefined
  if (!page?.route || typeof page.getTabBar !== 'function') return

  const selected = tabRoutes.indexOf(page.route.replace(/^\//, ''))
  if (selected < 0) return

  const update = (tabBar?: TabBarInstance) => { if (tabBar) apply(tabBar, selected) }
  const tabBar = page.getTabBar(update)
  update(tabBar)
}

export const syncTabBarSelection = () => {
  updateTabBar((bar, selected) => bar.setData({ selected, isShow: isShow.value }))
}

export const setTabBarSheetOpen = (sheetOpen: boolean) => {
  updateTabBar(bar => bar.setData({ sheetOpen, createMenuVisible: false }))
}
