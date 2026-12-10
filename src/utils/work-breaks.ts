import { todayString } from '@/utils/date'

export const workBreaksStorageKey = 'love-archive:work-breaks'
export const workBreaksPath = '/pages/work-breaks/index'

export const workBreakActions = [
  { key: 'drink', title: '喝一杯', unit: '杯', examples: '水、茶、咖啡、奶茶', feedback: '这杯，带薪喝的。' },
  { key: 'eyes', title: '歇歇眼', unit: '回', examples: '望窗外、闭眼、发呆', feedback: '眼睛也下了会儿班。' },
  { key: 'walk', title: '出去走走', unit: '趟', examples: '逛走廊、下楼透气', feedback: '这几步，是给自己走的。' },
  { key: 'toilet', title: '上个厕所', unit: '趟', examples: '带薪上个厕所', feedback: '这一趟，照样算工龄。' },
  { key: 'stretch', title: '提肛放松', unit: '回', examples: '伸懒腰、转肩、提肛', feedback: '舒坦了，这一下值。' },
  { key: 'mood', title: '忙里偷乐', unit: '回', examples: '听歌、零食、聊闲天', feedback: '这点快乐，也算工时。' },
  { key: 'boss_noise', title: '领导白噪音', unit: '回', examples: '听画饼，左耳进右耳出', feedback: '音量挺大，信息量不多。' },
  { key: 'study', title: '带薪学习', unit: '回', examples: '学想学的，做想做的', feedback: '这会儿算工时，学到的算自己的。' },
] as const

export type BreakAction = typeof workBreakActions[number]
export type BreakKey = BreakAction['key']
export type WorkBreakCounts = Record<BreakKey, number>
export interface DailyBreaks {
  date: string
  counts: WorkBreakCounts
  last: BreakKey | null
  recent: BreakKey[]
}

const breakKeys = workBreakActions.map(({ key }) => key)
export const emptyWorkBreakCounts = (): WorkBreakCounts => ({
  drink: 0, eyes: 0, walk: 0, toilet: 0, stretch: 0, mood: 0, boss_noise: 0, study: 0,
})
export const workBreakIcon = (key: BreakKey) => `/static/icons/work-breaks/${key}.png`

export const readSavedWorkBreaks = (date: string) => {
  const counts = emptyWorkBreakCounts()
  const saved = uni.getStorageSync(workBreaksStorageKey) as Partial<DailyBreaks> | undefined
  if (saved?.date !== date) return { date, counts, last: null, recent: undefined }

  for (const key of breakKeys) {
    const count = saved.counts?.[key]
    if (typeof count === 'number' && Number.isSafeInteger(count) && count > 0) counts[key] = count
  }
  const last = breakKeys.find(key => key === saved.last && counts[key] > 0) ?? null
  return { date, counts, last, recent: saved.recent }
}

export const sumWorkBreaks = (counts: WorkBreakCounts) =>
  breakKeys.reduce((total, key) => total + counts[key], 0)

export const readTodayWorkBreakCounts = () => {
  try {
    return readSavedWorkBreaks(todayString()).counts
  } catch {
    return null
  }
}

const shanghaiOffset = 8 * 60 * 60 * 1000
const dayLength = 24 * 60 * 60 * 1000
export const todayWorkBreakInShanghai = () => new Date(Date.now() + shanghaiOffset).toISOString().slice(0, 10)

export const millisecondsUntilWorkBreakDayEnds = (useServerDate = false) => {
  if (useServerDate) return dayLength - (Date.now() + shanghaiOffset) % dayLength
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return midnight.getTime() - now.getTime()
}
