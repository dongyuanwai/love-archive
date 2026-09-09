import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  completeLittleThing,
  createLittleThing,
  deleteLittleThing,
  listAllLittleThings,
  littleThingCategories,
  undoLittleThingCompletion,
  updateLittleThing,
  type LittleThing,
  type LittleThingCompletion,
  type LittleThingDraft,
} from '@/api/little-things'
import { ApiError } from '@/api/request'
import { useArchiveStore } from '@/stores/archive'

export { littleThingCategories }
export type { LittleThing, LittleThingCategory } from '@/api/little-things'

const ideaGroups = [
  [
    '牵手散一次步', '一起做一顿晚餐', '给对方挑一本书', '一起去买早餐',
    '交换最近喜欢的歌', '陪对方做一件喜欢的事', '一起逛一次超市', '认真拥抱一分钟',
    '一起早起看城市醒来', '分享今天最开心的小事', '关掉手机聊天一小时', '为对方拍一张生活照',
    '一起制定周末小计划', '给对方写一张暖心便签', '一起打扫并布置房间', '学会对方喜欢的一道菜',
    '一起散步去买夜宵', '睡前聊聊今天的心情', '交换彼此的童年故事', '认真说一次谢谢和爱你',
  ],
  [
    '一起看一次日落', '找个晴天去野餐', '逛一家没去过的小店', '去附近的公园走走',
    '一起看一场展览', '坐公交去一个新地方', '一起早起看一次日出', '去海边安静地听浪',
    '一起爬山看风景', '去一次游乐园', '一起坐一次摩天轮', '沿着河边骑一次车',
    '一起去逛动物园', '看一场喜欢的现场演出', '一起看一场电影', '去陌生街区散步探索',
    '一起去一座新城市', '坐火车来一次短途旅行', '雨天共撑一把伞散步', '一起露营看星星',
  ],
  [
    '一起拼一幅拼图', '挑一部老电影重看', '做一份简单的甜点', '整理一次共同照片',
    '一起种一盆植物', '交换拿手菜的做法', '在家吃一顿小火锅', '分工完成一次大扫除',
    '一起玩一晚桌游', '合作搭一套积木', '准备一次居家下午茶', '教会对方一项小技能',
    '一起学做一道新菜', '重新布置家里的小角落', '一起听歌安静待一会儿', '轮流读一段喜欢的文字',
    '一起过一个慵懒周末', '为节日装饰一次房间', '一起整理一份家庭清单', '在家拍一组有趣的照片',
  ],
  [
    '拍一张自然的合照', '给对方写一封信', '重走第一次约会的路线', '做一本小小的回忆册',
    '录下一段给未来的话', '给平凡的一天拍张照片', '一起拍一组大头贴', '把喜欢的合照洗出来',
    '收藏两个人的票根', '埋下一只回忆时间胶囊', '为对方录一段晚安语音', '每年回答同一组问题',
    '讲讲第一次见面的印象', '制作一份两人的歌单', '写下共同的愿望清单', '认真为对方庆祝生日',
    '创造一个纪念日仪式', '多年后重拍一张旧照片', '标记一起去过的地方', '一起写一份年度回忆',
  ],
  [
    '同时看一部电影', '分享今天窗外的风景', '在两地做同一道菜', '一起听完一张专辑',
    '视频时画一张彼此的画像', '商量下一次见面的安排', '互道一周早安和晚安', '视频连线一起吃顿饭',
    '做一个见面倒计时', '给对方打一次起床电话', '在共享文档里交换情书', '约好同时完成一次运动',
    '拍下同一时刻的天空', '视频碰杯庆祝一件小事', '一起玩一款双人游戏', '线上参观一次博物馆',
    '交换一周的语音日记', '一起读完同一本书', '为下次见面挑一套穿搭', '在同一天抬头看看月亮',
  ],
]

export const littleThingIdeas = ideaGroups.flatMap((titles, group) => titles.map((title, index) => ({
  id: `little-thing-${group}-${index}`,
  title,
  category: littleThingCategories[group]!,
})))

export const useLittleThingsStore = defineStore('little-things', () => {
  const archive = useArchiveStore()
  const items = ref<LittleThing[]>([])
  const moodDraft = ref<{ content: string; date: string } | null>(null)
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref('')
  let requestId = 0
  const userId = computed(() => archive.user.isLoggedIn ? archive.user.id || '' : '')
  const contextKey = computed(() => `${userId.value}:${archive.activeRelationship?.id || ''}`)

  const upsert = (item: LittleThing) => {
    const index = items.value.findIndex((entry) => entry.id === item.id)
    if (index < 0) items.value.unshift(item)
    else items.value[index] = item
    error.value = ''
    loaded.value = true
  }

  const reload = async () => {
    const currentRequest = ++requestId
    const currentUser = userId.value
    error.value = ''
    if (!currentUser) {
      items.value = []
      loaded.value = false
      loading.value = false
      return
    }
    loading.value = true
    try {
      const result = await listAllLittleThings()
      if (currentRequest !== requestId || userId.value !== currentUser) return
      items.value = result
      loaded.value = true
    } catch (reason) {
      if (currentRequest !== requestId || userId.value !== currentUser) return
      if (reason instanceof ApiError && reason.statusCode === 401) {
        archive.logout()
        return
      }
      error.value = reason instanceof Error ? reason.message : '小事清单加载失败'
    } finally {
      if (currentRequest === requestId) loading.value = false
    }
  }

  watch(contextKey, (next, previous) => {
    if (previous !== undefined && next !== previous) {
      items.value = []
      loaded.value = false
    }
    void reload()
  }, { immediate: true, flush: 'sync' })

  const add = async (draft: LittleThingDraft) => {
    const item = await createLittleThing(draft)
    upsert(item)
    return item
  }

  const update = async (id: string, draft: LittleThingDraft) => {
    const item = await updateLittleThing(id, draft)
    upsert(item)
    return item
  }

  const complete = async (id: string, input: LittleThingCompletion) => {
    const item = await completeLittleThing(id, input)
    upsert(item)
    return item
  }

  const undo = async (id: string) => {
    const item = await undoLittleThingCompletion(id)
    upsert(item)
    return item
  }

  const remove = async (id: string) => {
    await deleteLittleThing(id)
    items.value = items.value.filter((item) => item.id !== id)
  }

  const pending = computed(() => items.value.filter((item) => !item.completedDate))
  const completed = computed(() => items.value
    .filter((item) => item.completedDate)
    .sort((a, b) => b.completedDate.localeCompare(a.completedDate)))

  return { items, pending, completed, moodDraft, loading, loaded, error, reload, add, update, complete, undo, remove }
})
